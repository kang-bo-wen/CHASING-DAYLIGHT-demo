const vertexSource = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const fragmentSource = `#version 300 es
precision highp float;

uniform sampler2D earth;
uniform vec2 center;
uniform float radius;
uniform mat3 cameraBasis;
uniform mat3 stormBasis;
uniform float time;
uniform float flash;
uniform float intro;
out vec4 color;

const vec3 sun = vec3(-0.73, 0.40, 0.55);

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1) * 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 p) {
  vec3 cell = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(cell),hash(cell+vec3(1,0,0)),f.x),
                 mix(hash(cell+vec3(0,1,0)),hash(cell+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(cell+vec3(0,0,1)),hash(cell+vec3(1,0,1)),f.x),
                 mix(hash(cell+vec3(0,1,1)),hash(cell+vec3(1,1,1)),f.x),f.y),f.z);
}
float detail(vec3 p) {
  return noise(p)*0.57 + noise(p*2.13)*0.27 + noise(p*4.3)*0.16;
}

float cloudDensity(vec3 p) {
  p.y += .023*sin(p.x*21.0+p.z*19.0);
  vec3 lowDeck = (p-vec3(-.02,-.01,.036))/vec3(.24,.13,.037);
  vec3 tower = (p-vec3(-.045,.016,.086))/vec3(.153,.102,.074);
  vec3 anvil = (p-vec3(.064,.043,.112))/vec3(.168,.106,.042);
  vec3 feeder = (p-vec3(-.14,-.055,.041))/vec3(.095,.077,.035);
  float shape = 1.0-min(min(length(lowDeck),length(tower)),min(length(anvil),length(feeder)));
  return clamp(shape*2.15 + (detail(p*18.0-vec3(time*.19,0,0))-.54)*1.04,0.0,1.0);
}

vec3 paintSurface(vec3 position, vec2 uv, float day) {
  vec3 geography = texture(earth,uv).rgb;
  float land = smoothstep(.19,.83,geography.r);
  float ice = land*smoothstep(.51,.77,geography.b)*smoothstep(.65,.87,abs(position.y));
  float terrain = textureLod(earth,uv,2.4).g;
  float stepShade = .24*smoothstep(.17,.20,terrain) + .30*smoothstep(.27,.30,terrain)
    + .33*smoothstep(.40,.44,terrain) + .13*smoothstep(.60,.64,terrain);
  vec3 ground = mix(vec3(.24,.35,.36),vec3(.48,.559,.50),stepShade);
  ground = mix(ground,vec3(.63,.59,.46),smoothstep(.22,.55,terrain-geography.b)*.83);
  ground = mix(ground,vec3(.71,.79,.79),ice);

  // Apply the layered slate and teal tones of the game's ocean to the sphere.
  float broad = noise(position*9.0);
  vec3 water = mix(vec3(.081,.169,.219),vec3(.176,.337,.365),broad*.54+day*.29);
  float swell = sin(position.y*165.0+20.0*noise(position*9.0)
    + 2.3*sin(position.x*24.0+position.z*19.0) + time*.9);
  float foam = smoothstep(.88,.995,swell)*smoothstep(.44,.68,noise(position*64.0));
  water += vec3(.068,.106,.106)*foam;
  float shelf = smoothstep(.17,.42,geography.g);
  water = mix(water,vec3(.26,.40,.42),shelf*.30);
  float shore = 4.0*land*(1.0-land);
  return mix(water,ground,max(land,ice)) + vec3(.072,.105,.087)*shore;
}

void main() {
  vec2 xy = (gl_FragCoord.xy-center)/radius;
  float d2 = dot(xy,xy);
  vec3 view = cameraBasis[2];
  vec3 origin = cameraBasis * vec3(xy,0.0);
  vec3 outColor = vec3(0.0);
  float opacity = 0.0;
  float hit = d2 < 1.0 ? sqrt(1.0-d2) : -3.0;

  if (d2 < 1.0) {
    vec3 n = origin + view*hit;
    vec2 uv = vec2(atan(n.x,n.z)/6.2831853+.5, .5-asin(n.y)/3.1415927);
    vec3 titleSun = normalize(cameraBasis*vec3(.57,.64,.35));
    float angle = dot(n,mix(sun,titleSun,intro));
    float day = smoothstep(-.58+intro*.37,.65+intro*.08,angle);
    vec3 surface = paintSurface(n,uv,day);
    vec3 seaTint = vec3(.046,.092,.147);
    vec3 belowStorm = transpose(stormBasis)*n-vec3(0,0,1);
    vec2 stormDistance = belowStorm.xy*vec2(5.5,8.5);
    float shadow = exp(-dot(stormDistance,stormDistance))*step(0.0,belowStorm.z+1.0);
    float stormLight = flash*shadow;
    outColor = mix(surface,seaTint,.45-day*.38) * (.68-intro*.28+day*(.49+intro*.35)) * (1.0-shadow*.39);
    outColor += pow(1.0-hit,2.9)*vec3(.163,.26,.30) * (.43+.57*day);
    float sunrise = exp(-7.2*abs(angle-.53))*pow(1.0-hit,2.2);
    outColor += vec3(.57,.31,.13)*sunrise*intro;
    outColor += stormLight * vec3(.19,.30,.46);
    opacity = 1.0;
  } else {
    float rim = exp(-75.0*(sqrt(d2)-1.0));
    float morning = clamp(xy.x*.67+xy.y*.52,0.0,1.0)*intro;
    outColor = mix(vec3(.28,.49,.58),vec3(1.0,.72,.44),morning);
    opacity = (.35+.39*morning) * rim;
  }

  // A compact volume anchors the cloud mass to one location on the rotating globe.
  mat3 toLocal = transpose(stormBasis);
  vec3 localOrigin = toLocal*origin-vec3(0,0,1);
  vec3 localView = toLocal*view;
  vec3 bounds = vec3(.30,.179,.118);
  vec3 ray = localView/bounds;
  vec3 start = (localOrigin-vec3(0,0,.074))/bounds;
  float a = dot(ray,ray), b = dot(start,ray), c = dot(start,start)-1.0;
  float discriminant = b*b-a*c;
  if (discriminant > 0.0) {
    float near = (-b+sqrt(discriminant))/a;
    float far = max(hit,(-b-sqrt(discriminant))/a);
    if (near > far) {
      float stride = (near-far)/32.0;
      vec4 cloud = vec4(0);
      vec3 localSun = toLocal*sun;
      for (int i=0; i<32; i++) {
        vec3 p = localOrigin + localView*(near-(float(i)+.5)*stride);
        float density = cloudDensity(p);
        if (density > .002) {
          float exposure = .47+1.65*(density-cloudDensity(p+localSun*.031));
          float light = .25*smoothstep(.21,.31,exposure)+.34*smoothstep(.46,.52,exposure)
            +.41*smoothstep(.67,.75,exposure);
          float top = .18 + .82*smoothstep(.022,.15,p.z);
          vec3 lit = mix(vec3(.095,.143,.207),vec3(.63,.71,.75),light*top);
          lit += flash*vec3(.37,.55,.90)*exp(-14.0*length(p-vec3(-.02,0,.053)));
          float alpha = 1.0-exp(-stride*density*69.0);
          cloud += (1.0-cloud.a)*vec4(lit*alpha,alpha);
          if (cloud.a > .985) break;
        }
      }
      float combined = cloud.a + (1.0-cloud.a)*opacity;
      outColor = (cloud.rgb+outColor*opacity*(1.0-cloud.a))/max(combined,.001);
      opacity = combined;
    }
  }
  color = vec4(outColor,opacity);
}`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader));
  }
  return shader;
}

export function createGlobe(canvas) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, premultipliedAlpha: false });
  if (!gl) return null;
  const program = gl.createProgram();
  gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const uniforms = Object.fromEntries(
    ["center", "radius", "cameraBasis", "stormBasis", "time", "flash", "intro"].map(name => [name, gl.getUniformLocation(program,name)])
  );
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([37, 79, 100, 255]));
  const image = new Image();
  image.onload = () => {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  };
  image.src = new URL("./earth.jpg", import.meta.url);
  return ({ x, y, radius, ratio, basis, storm, time, flash, intro }) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uniforms.center, x*ratio, canvas.height-y*ratio);
    gl.uniform1f(uniforms.radius, radius*ratio);
    gl.uniformMatrix3fv(uniforms.cameraBasis, false, basis);
    gl.uniformMatrix3fv(uniforms.stormBasis, false, storm);
    gl.uniform1f(uniforms.time, time);
    gl.uniform1f(uniforms.flash, flash);
    gl.uniform1f(uniforms.intro, intro);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

