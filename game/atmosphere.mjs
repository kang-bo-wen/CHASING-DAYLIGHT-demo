// Data-only art settings. A package never supplies executable drawing code.
export const maxScenes = 12;
export const animations = { still:"静态原画", light:"流动天光", overcast:"海上 · 阴云", storm:"海上 · 风暴", sunset:"海上 · 晚霞",
  icewall:"离乡 · 冰山初现", sundown:"离乡 · 见日" };
export const iceScene = id => id==="icewall" || id==="sundown";
export function layerMatches(id,atlas) {
  if (id==="still" || id==="light") return true;
  return iceScene(id) ? atlas?.width===3200 && atlas.height===2000 : atlas?.width===1920 && atlas.height===1600;
}
export const channels = {
  master:"全局强度", wind:"风纹", wake:"翼尖尾流", rain:"雨", snow:"雪", fog:"雾", cloud:"云絮",
  spray:"水花", dust:"微尘", sun:"光斑", lightning:"闪电", speed:"速度线"
};
export const settings={
  rain:{angle:["风偏角（°）",-50,60,1,37.6],length:["雨丝长度（%）",20,200,1,100]},
  lightning:{first:["首次闪电（秒）",0,7200,.1,4.6],interval:["间隔（秒）",2,7200,.1,10.9]}
};
export const presets = {
  "高空飞行":{wind:.8,wake:.8,cloud:.45},
  "海上风暴":{wind:1,wake:.8,rain:.88,fog:.42,spray:.8,lightning:.6,speed:.38},
  "极地迁徙":{wind:.58,wake:.66,snow:.83,fog:.26},
  "峡谷穿梭":{wind:.78,wake:.7,dust:.75,speed:.7},
  "黄昏归途":{wind:.3,wake:.55,sun:.7,dust:.32},
  "城市夜航":{wind:.52,wake:.65,dust:.24,cloud:.12},
  "仅保留风与尾流":{wind:1,wake:1},
  "清空特效":{}
};
export function environment(values={wind:1,wake:1}) {
  return Object.fromEntries(Object.keys(channels).map(key=>[key,{
    enabled:key==="master" || Object.hasOwn(values,key),
    strength:values[key] ?? (key==="master" ? 1 : .65),
    mode:"smooth",points:[]
  }]));
}
const unit = x => Number.isFinite(x) && x>=0 && x<=1;
export function validateEnvironment(data) {
  if (data===undefined) return;
  if (!data || typeof data!=="object" || Array.isArray(data)) throw new Error("前景配置无效");
  for (const [name,track] of Object.entries(data)) {
    for (const [key,[,min,max]] of Object.entries(settings[name] ?? {})) {
      const v=track?.[key];
      if (v!==undefined && (!Number.isFinite(v) || v<min || v>max)) throw new Error("特效参数超出范围");
    }
    if (!Object.hasOwn(channels,name) || !track || typeof track.enabled!=="boolean" ||
        !unit(track.strength) || !["linear","smooth","step"].includes(track.mode) ||
        !Array.isArray(track.points) || track.points.length>2048 ||
        track.points.some((p,i)=>!Array.isArray(p) || p.length!==2 || !Number.isFinite(p[0]) ||
          p[0]<0 || p[0]>7200 || (i && p[0]<=track.points[i-1][0]) || !unit(p[1]))) {
      throw new Error("请检查前景强度、曲线与关键点时间");
    }
  }
}
export function validateScene(cue) {
  if ((cue.animation!==undefined && (typeof cue.animation!=="string" || !Object.hasOwn(animations,cue.animation))) ||
      (cue.amount!==undefined && !unit(cue.amount)) ||
      (cue.transition!==undefined && !["cut","fade","mist"].includes(cue.transition)) ||
      (cue.layer!==undefined && (!(cue.layer instanceof Blob) || cue.layer.type!=="image/webp" || !cue.layer.size || cue.layer.size>10485760))) {
    throw new Error("请检查场景动画、图层和衔接设置");
  }
}
export function sample(track,t) {
  const {points,mode,strength} = track;
  if (!points.length) return strength;
  let a=0,b=points.length;
  while (a<b) {
    const i=(a+b)>>1;
    if (points[i][0]<=t) a=i+1;
    else b=i;
  }
  if (!a) return points[0][1];
  const [at,v] = points[a-1];
  if (a===points.length || mode==="step") return v;
  const [end,w]=points[a], u=(t-at)/(end-at);
  return v+(w-v)*(mode==="smooth" ? u*u*(3-2*u) : u);
}
export function intensity(data,t) {
  const master=data.master.enabled ? sample(data.master,t) : 0;
  return Object.fromEntries(Object.entries(data).map(([key,track])=>[key,
    key==="master" ? master : track.enabled ? master*sample(track,t) : 0]));
}
