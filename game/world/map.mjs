import { createGlobe } from "./globe.mjs";

const radians = Math.PI / 180;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const local = (selector, node = document) => node.querySelector(selector);

function basis(lat, lon) {
  const a = lat * radians, b = lon * radians;
  return [
    Math.cos(b), 0, -Math.sin(b),
    -Math.sin(a)*Math.sin(b), Math.cos(a), -Math.sin(a)*Math.cos(b),
    Math.cos(a)*Math.sin(b), Math.sin(a), Math.cos(a)*Math.cos(b),
  ];
}

function span(from, to, t) {
  return from.map((axis, i) => axis + (to[i]-axis)*t);
}

function surface(station) {
  return basis(station.lat, station.lon).slice(6);
}

function arc(a, b, t, lift) {
  const point = span(a,b,t);
  const scale = (1+Math.sin(t*Math.PI)*lift)/Math.hypot(...point);
  return point.map(axis => axis*scale);
}

const atlantic = basis(44,-39);
const restingView = { lat: 19, lon: -28, zoom: 1 };
const titleView = { lat: 23, lon: -43, zoom: 1 };
const stars = Array.from({length:150}, (_,i) => {
  const fract = x => x - Math.floor(x);
  return [fract(Math.sin(i*66.3)*8975),fract(Math.sin(i*93.4)*3724), .13+.59*fract(Math.sin(i*13.9)*7152)];
});

export function mountWorld(root, { stations, motion, onFly, onExit, onSelect }) {
  const buildRoute = () => stations.flatMap(station => [
    ...(station.via ?? []).map(([lat,lon]) => ({ point: surface({lat,lon}), station })),
    { point: surface(station), station },
  ]);
  const buildTitleRoute = () => route.length < 2 ? [] : Array.from({length:103},(_,i) => {
    const t = i * (route.length-1) / 102;
    const segment = Math.min(route.length-2,Math.floor(t));
    return arc(route[segment].point,route[segment+1].point,t-segment,.031);
  });
  const scene = local("#world-scene",root), canvas = local("#globe",root);
  const overlay = local("#world-overlay",root), ctx = overlay.getContext("2d");
  const list = local("#world-list",root), markers = local("#world-markers",root);
  const fly = local("#world-fly",root), status = local("#world-status",root);
  let drawGlobe;
  try {
    drawGlobe = createGlobe(canvas);
  } catch (error) {
    console.error(error);
  }
  scene.classList.toggle("globe-fallback", !drawGlobe);
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    drawGlobe = null;
    scene.classList.add("globe-fallback");
  });
  canvas.addEventListener("webglcontextrestored", () => {
    drawGlobe = createGlobe(canvas);
    scene.classList.toggle("globe-fallback", !drawGlobe);
  });

  const controls = [...root.querySelectorAll(".world-tools, .world-panel, #world-list, #world-markers")];
  let view = {...titleView}, target = {...titleView};
  let selection = 0, loadState = "loading", waiting = false, message = "";
  const log = local("#world-log",root), logDialog = local("#flight-log",document);
  let results = {};
  const resultKey = "notedash-flight-results";
  try { results = Object.assign(Object.create(null), JSON.parse(localStorage.getItem(resultKey) ?? "{}")); }
  catch { results = Object.create(null); }
  let frameId, drag, lastFrame = 0, intro = 1, isTitle = true;

  const buildEntries = () => stations.map((station, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "world-stop";
    button.textContent = station.name;
    button.title = station.region;
    button.onclick = () => select(i,true);
    list.append(button);
    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = "world-pin";
    marker.setAttribute("aria-label", "聚焦" + station.name);
    const name = document.createElement("span");
    name.textContent = station.name;
    marker.append(name);
    marker.onclick = () => select(i,true);
    markers.append(marker);
    return { button, marker };
  });

  let route = buildRoute(), titleRoute = buildTitleRoute(), entries = buildEntries();

  function updatePanel() {
    const station = stations[selection];
    if (!station) {
      local("#world-region",root).textContent = "迁徙地图";
      local("#world-name",root).textContent = "暂无航线";
      local("#world-description",root).textContent = "第一站尚未设定。拖动地球可以浏览世界。";
      list.hidden = markers.hidden = fly.hidden = log.hidden = true;
      for (const id of ["#world-track","#world-result","#world-planned"]) local(id,root).hidden = true;
      status.textContent = "";
      fly.disabled = true;
      return;
    }
    list.hidden = markers.hidden = false;
    local("#world-region",root).textContent = station.region;
    local("#world-name",root).textContent = station.name;
    local("#world-description",root).textContent = station.description ?? "";
    const result = results[station.id];
    const playable = Boolean(station.level);
    local("#world-track",root).hidden = !playable || !station.track;
    local("#world-track strong",root).textContent = station.track ?? "";
    local("#world-result",root).hidden = !playable || typeof result !== "string";
    local("#world-result",root).textContent = result ?? "";
    fly.hidden = !playable;
    fly.disabled = waiting || loadState === "loading";
    fly.textContent = waiting ? "正在起飞" : loadState === "failed" ? "重新加载关卡"
      : loadState === "loading" ? "加载关卡中" : result ? "再次飞行" : "开始飞行";
    local("#world-planned",root).hidden = playable;
    log.hidden = !station.log;
    status.textContent = message || (playable && loadState === "failed" ? "关卡加载失败，请重试。" : "");
    entries.forEach(({button,marker}, i) => {
      button.setAttribute("aria-pressed",String(i === selection));
      marker.setAttribute("aria-pressed",String(i === selection));
    });
  }

  function select(i, focus = false) {
    if (waiting || !stations.length) return;
    const next = (i + stations.length) % stations.length;
    const changed = next !== selection;
    selection = next;
    if (changed) { loadState = "loading"; message = ""; }
    if (focus) {
      const station = stations[selection];
      const lon = station.lon + 5;
      const difference = ((lon - view.lon + 540) % 360 + 360) % 360 - 180;
      target = { lat: station.lat - 9, lon: view.lon + difference, zoom: 1.39 };
    }
    updatePanel();
    if (changed) onSelect(stations[selection]);
  }

  fly.onclick = () => { if (stations[selection]?.level) onFly(stations[selection]); };
  log.onclick = () => {
    const station = stations[selection];
    if (!station?.log) return;
    local("#flight-log-title",logDialog).textContent = station.name + " · 飞行日志";
    local("#flight-log-text",logDialog).textContent = station.log;
    logDialog.showModal();
  };
  local("#world-home",root).onclick = () => { if (!waiting) onExit(); };
  local("#world-overview",root).onclick = () => {
    const lon = restingView.lon + 360*Math.round((view.lon-restingView.lon)/360);
    target = {...restingView,lon};
  };
  root.addEventListener("keydown", event => {
    if (event.target.tagName === "SELECT") return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      select(selection + (event.key === "ArrowLeft" ? -1 : 1),true);
    } else if (event.key === "Escape" && !waiting) {
      onExit();
    }
  });
  scene.addEventListener("pointerdown", event => {
    if (event.target.closest("button") || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    scene.setPointerCapture(event.pointerId);
  });
  scene.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    target.lon -= (event.clientX-drag.x)*.24/target.zoom;
    target.lat = clamp(target.lat +(event.clientY-drag.y)*.21/target.zoom,-76,76);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  scene.addEventListener("lostpointercapture", () => { drag = null; });
  scene.addEventListener("wheel", event => {
    event.preventDefault();
    target.zoom = clamp(target.zoom*Math.exp(-event.deltaY*.001),1,2.12);
  }, { passive: false });

  function draw(now) {
    frameId = requestAnimationFrame(draw);
    const elapsed = now-lastFrame;
    if (elapsed < 30) return;
    lastFrame = now;
    const step = motion ? 1-Math.exp(-Math.min(elapsed,75)/220) : 1;
    for (const key of ["lat","lon","zoom"]) view[key] += (target[key]-view[key])*step;
    intro += (Number(isTitle)-intro)*step;
    const {clientWidth: width, clientHeight: height} = scene;
    if (!width || !height) return;
    const ratio = Math.min(1.35,devicePixelRatio,1220/Math.max(width,height));
    for (const layer of [canvas,overlay]) {
      const w = Math.round(width*ratio), h = Math.round(height*ratio);
      if (layer.width !== w || layer.height !== h) {
        layer.width = w;
        layer.height = h;
      }
    }
    const compact = matchMedia("(max-width: 760px) and (max-aspect-ratio: 1/1)").matches;
    const x = width*(compact ? .50 : .675+.112*intro);
    const y = height*(compact ? .319+.339*intro : .55+.13*intro);
    const mapRadius = Math.min(width*(compact ? .41 : .278),height*(compact ? .263 : .445))*view.zoom;
    const coverRadius = compact ? Math.min(width*.72,height*.47) : Math.min(width*.405,height*.65);
    const radius = mapRadius+(coverRadius-mapRadius)*intro;
    const camera = basis(view.lat,view.lon);
    const dot = (point,i) => point[0]*camera[i]+point[1]*camera[i+1]+point[2]*camera[i+2];
    const project = point => [x+dot(point,0)*radius,y-dot(point,3)*radius,dot(point,6)];
    const stormAge = motion ? now/1000 : 0;
    // The lightning is local to the cloud, with short isolated pulses.
    const cycle = stormAge % 5.1;
    const flash = motion && dot(atlantic.slice(6),6) > .9 ? Math.max(0,1-Math.abs(cycle-3.2)*5)*.86*(1-intro) : 0;
    if (drawGlobe) drawGlobe({x,y,radius,ratio,basis:camera,storm:atlantic,time:stormAge,flash,intro});
    if (!drawGlobe) {
      scene.style.setProperty("--fallback-x", x+"px");
      scene.style.setProperty("--fallback-y", y+"px");
      scene.style.setProperty("--fallback-size", radius*2+"px");
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,width,height);
    ctx.fillStyle = "#cad6d6";
    for (const [u,v,light] of stars) {
      const sx = u*width, sy = v*height;
      if (Math.hypot(sx-x,sy-y) < radius*1.02) continue;
      ctx.globalAlpha = light*.37;
      ctx.fillRect(sx,sy,light > .6 ? 1.55 : 1,light > .6 ? 1.55 : 1);
    }
    ctx.globalAlpha = 1;

    const drawLine = (points, color, lineWidth, dash = []) => {
      ctx.beginPath();
      let visible = false;
      for (const point of points) {
        const [px,py,z] = project(point);
        if (z < .045) {
          visible = false;
          continue;
        }
        if (visible) ctx.lineTo(px,py);
        else ctx.moveTo(px,py);
        visible = true;
      }
      ctx.setLineDash(dash);
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
      ctx.setLineDash([]);
    };
    for (let i = 1; i < route.length; i++) {
      const station = route[i].station;
      const current = station === stations[selection];
      const completed = station?.level && Boolean(results[station.id]);
      const points = Array.from({length:32}, (_,j) => arc(route[i-1].point,route[i].point,j/31,current ? .045 : .029));
      ctx.globalAlpha = 1-intro;
      if (current) drawLine(points,"#abd9ef27",5,[3,6]);
      drawLine(points,completed ? "#ffd47f" : current ? "#bde8ff" : "#aac0c63b",
        completed || current ? 1.5 : 1,completed ? [] : [3,6]);
    }
    if (intro > .005 && titleRoute.length) {
      ctx.globalAlpha = intro;
      paintTitleRoute(ctx,project,drawLine,stormAge,motion,titleRoute);
    }
    ctx.globalAlpha = 1;

    const localStorm = (east,north,altitude) => [0,1,2].map(i =>
      atlantic[i]*east+atlantic[i+3]*north+atlantic[i+6]*(1+altitude));
    if (!isTitle && view.zoom > 1.12 && dot(atlantic.slice(6),6) > .35) {
      if (motion) {
        for (let i = 0; i < 68; i++) {
          const east = Math.sin(i*8.27)*.191, north = .054+Math.cos(i*6.26)*.087;
          const phase = (stormAge*1.47+i*.618)%1;
          const height = .049*(1-phase);
          drawLine([localStorm(east,north,height),localStorm(east+.004,north-.008,height-.016)],
            "rgba(174,221,255,"+(.48*(1-phase))+")",1);
        }
      }
      if (flash > .05) {
        const bolt = [[-.048,.016,.068],[-.027,.011,.049],[-.045,.003,.037],[-.019,-.008,.025],[-.016,-.016,.004]]
          .map(p => localStorm(...p));
        ctx.shadowColor = "#85bcff";
        ctx.shadowBlur = 16;
        ctx.globalAlpha = flash;
        drawLine(bolt,"#90b8ff",5);
        ctx.shadowBlur = 0;
        drawLine(bolt,"#f3fbff",1.7);
        ctx.globalAlpha = 1;
      }
      const ripples = 1+Math.floor(view.zoom*4);
      for (let i = 0; i < ripples; i++) {
        const east = -.22+i*.055;
        const north = -.09 + .042*Math.sin(i*2.5);
        const drift = .009*Math.sin(stormAge*1.8+i);
        const points = Array.from({length:8},(_,j) =>
          localStorm(east+j*.009+drift,north+.005*Math.sin(j*.48+i),.006));
        drawLine(points,"#acccd57a",1.15);
      }
    }
    entries.forEach(({marker},i) => {
      const point = surface(stations[i]).map(axis => axis*1.016);
      const [px,py,z] = project(point);
      marker.hidden = z < .11 || px < 17 || px > width-17 || py < 33 || py > height-30;
      marker.style.left = px+"px";
      marker.style.top = py+"px";
    });
  }

  function showScene(title) {
    isTitle = title;
    root.dataset.view = title ? "title" : "map";
    root.setAttribute("aria-hidden",String(title));
    for (const node of controls) node.inert = title;
    root.hidden = false;
    cancelAnimationFrame(frameId);
    frameId = requestAnimationFrame(draw);
  }

  updatePanel();
  return {
    updateStations(next) {
      const current = stations[selection]?.id;
      stations = next;
      selection = Math.max(0,stations.findIndex(s=>s.id===current));
      list.replaceChildren();
      markers.replaceChildren();
      route = buildRoute();
      titleRoute = buildTitleRoute();
      entries = buildEntries();
      message = "";
      loadState = "loading";
      if (logDialog.open) logDialog.close();
      updatePanel();
      return stations[selection];
    },
    showTitle() {
      const lon = titleView.lon + 360*Math.round((view.lon-titleView.lon)/360);
      target = {...titleView,lon};
      showScene(true);
    },
    show({ focus = false } = {}) {
      if (focus) select(selection,true);
      else {
        const lon = restingView.lon + 360*Math.round((view.lon-restingView.lon)/360);
        target = {...restingView,lon};
      }
      showScene(false);
      local("#world-home",root).focus({preventScroll:true});
    },
    hide() {
      root.hidden = true;
      cancelAnimationFrame(frameId);
    },
    setLoadState(state) {
      loadState = state;
      message = "";
      updatePanel();
    },
    setLaunching(active) {
      waiting = active;
      updatePanel();
    },
    setResult(id, text) {
      results[id] = text;
      try { localStorage.setItem(resultKey,JSON.stringify(results)); } catch {}
      updatePanel();
    },
    setMessage(text) { message = text; updatePanel(); },
  };
}

function paintTitleRoute(ctx, project, drawLine, time, motion, titleRoute) {
  const frame = motion ? time*5.2%90 : 42;
  const head = 10+Math.floor(frame);
  const position = span(titleRoute[head],titleRoute[head+1],frame%1);
  const tail = [...titleRoute.slice(Math.max(0,head-32),head+1),position];
  const [x,y,z] = project(position);
  drawLine(titleRoute,"#dfd0b45f",1,[2,5]);
  if (z < .12) return;
  ctx.save();
  ctx.globalAlpha *= clamp(Math.min(frame,90-frame)/7,0,1);
  drawLine(tail,"#e7ac714b",5);
  drawLine(tail,"#ffe7bc",1.45);

  // A small tern banks into the route, with two distinct tail streamers.
  const [prevX,prevY] = project(titleRoute[head-1]);
  const flap = motion ? Math.sin(time*5)*3 : 0;
  ctx.translate(x,y);
  ctx.rotate(Math.atan2(y-prevY,x-prevX));
  ctx.fillStyle = "#fff8e2";
  ctx.shadowBlur = 13;
  ctx.shadowColor = "#ffe1a4";
  ctx.beginPath();
  ctx.moveTo(14,0);
  ctx.quadraticCurveTo(3,3,-10,1);
  ctx.lineTo(-18,5);
  ctx.lineTo(-13,0);
  ctx.lineTo(-18,-5);
  ctx.lineTo(-10,-1);
  ctx.quadraticCurveTo(-10,-9,-22,-19-flap);
  ctx.quadraticCurveTo(-8,-15,2,-2);
  ctx.quadraticCurveTo(-1,8,-13,17-flap);
  ctx.quadraticCurveTo(2,12,8,1);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
