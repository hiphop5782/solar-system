// 행성 겉모습 고도화 (클로드)
// - 행성·위성 표면 무늬를 GPU 셰이더로 한 번 구워서(bake) 씀: 3D 노이즈라 이음매·극 찌그러짐이 없고, 외부 사진을 안 써서 저작권 걱정이 없음
// - 지구·달만 three.js 예제 사진(지구 지형 보기에서 이미 쓰는 것)을 씀 + 밤 도시 불빛
// - 대기 테두리 빛, 살아 움직이는 태양, 토성 고리(카시니 간극)와 고리↔행성 그림자를 계산으로 그림
// - 그림자 맵은 지구·달만 남김(위성 그림자가 큰 검은 구멍처럼 보이던 문제)
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+10.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.5-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 105.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
float fbm(vec3 p, int oct){ float a=0.5, s=0.0; for(int i=0;i<8;i++){ if(i>=oct) break; s+=a*snoise(p); p=p*2.03+vec3(1.7,9.2,4.1); a*=0.5; } return s; }
vec3 hash33(vec3 p){ p=fract(p*vec3(0.1031,0.1030,0.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
// 크레이터 높이: 그릇(-) + 테두리(+)
float craters(vec3 p, float s, float density){
  vec3 q=p*s; vec3 c=floor(q); float h=0.0;
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) for(int z=-1;z<=1;z++){
    vec3 cc=c+vec3(float(x),float(y),float(z)); vec3 r=hash33(cc);
    if(r.z>density) continue;
    vec3 cp=cc+0.15+0.7*hash33(cc+7.7);
    float rad=0.18+0.32*r.x*r.x;
    float d=length(q-cp)/rad;
    if(d<1.6){ h+= (d<1.0 ? (d*d-1.0)*0.8 : 0.0) + exp(-pow((d-1.0)*4.5,2.0))*0.32; }
  }
  return h;
}
`;

// 행성 종류별 색 (sRGB 로 만들고 마지막에 선형으로 바꿔 저장)
const BAKE_FRAG = /* glsl */ `
precision highp float;
uniform int kind; uniform float seed; uniform int wantHeight;
uniform vec3 c1; uniform vec3 c2; uniform vec3 c3;
varying vec2 vUv;
${NOISE}
vec3 dirOf(vec2 uv){ float phi=uv.x*6.2831853; float th=(1.0-uv.y)*3.14159265; return vec3(-cos(phi)*sin(th), cos(th), sin(phi)*sin(th)); }
float lonOf(vec3 p){ return atan(p.z, -p.x); }
// 가스 행성 띠: 위도 + 옆으로 길게 늘어난 난류
float bandWarp(vec3 p, float stretch){ vec3 q=vec3(p.x, p.y*stretch, p.z); return fbm(q*2.2+seed, 5)*0.06 + fbm(q*7.0+seed*2.0, 4)*0.02; }
void main(){
  vec3 p=dirOf(vUv); vec3 sp=p+seed;
  vec3 col=c1; float h=0.0;
  if(kind==0){ // 수성·바위 위성: 크레이터
    float n=fbm(sp*3.0,6);
    h=craters(p,5.0,0.55)*0.6+craters(p,11.0,0.6)*0.35+craters(p,24.0,0.7)*0.18+n*0.12;
    col=mix(c2,c1,smoothstep(-0.5,0.5,n+0.3*fbm(sp*0.9,3)));
    col=mix(col,c3,clamp(h*0.9,0.0,0.6));
    col*=0.82+0.3*clamp(h+0.4,0.0,1.0);
  } else if(kind==1){ // 금성: 두꺼운 구름 소용돌이
    vec3 q=vec3(p.x,p.y*2.6,p.z);
    float w=fbm(q*1.6+seed,4);
    float n=fbm(q*2.4+vec3(w*1.8,0.0,w),6);
    col=mix(c2,c1,smoothstep(-0.6,0.6,n)); col=mix(col,c3,smoothstep(0.35,0.8,n)*0.6);
    col*=0.9+0.12*sin(p.y*9.0+w*4.0);
  } else if(kind==2){ // 화성
    float n=fbm(sp*2.2,7);
    float dark=smoothstep(0.05,0.35,fbm(sp*1.3+3.0,5)+0.25*n);
    float lat=p.y;
    h=craters(p,7.0,0.35)*0.4+craters(p,16.0,0.45)*0.2+n*0.35;
    col=mix(c1,c2,dark*0.75); col=mix(col,c3,smoothstep(0.2,0.7,n)*0.3);
    float lon=lonOf(p);
    float valles=exp(-pow((lat+0.12+0.05*sin(lon*3.0))*28.0,2.0))*smoothstep(0.9,0.2,abs(lon-1.2));
    col*=1.0-valles*0.45; h-=valles*0.6;
    float cap=smoothstep(0.86,0.93,abs(lat)+0.04*fbm(sp*6.0,3));
    col=mix(col,vec3(0.96,0.95,0.93),cap);
  } else if(kind==3 || kind==4){ // 목성(3) 토성(4): 띠
    float lat=p.y; float st=kind==3?9.0:6.0;
    vec3 sq=vec3(p.x,p.y*st,p.z);
    float y=lat+bandWarp(p,st)*(kind==3?1.0:0.6)+fbm(sq*4.0+vec3(fbm(sq*2.0,3)*1.5),4)*(kind==3?0.025:0.012); // 띠 가장자리 물결
    float b=sin(y*(kind==3?23.0:17.0))*0.5+0.5;
    float b2=sin(y*(kind==3?61.0:44.0)+1.3)*0.5+0.5;
    col=mix(c1,c2,smoothstep(0.25,0.75,b));
    col=mix(col,c3,smoothstep(0.55,0.95,b2)*(kind==3?0.35:0.2));
    float pole=smoothstep(0.65,0.95,abs(lat));
    col=mix(col,col*vec3(0.78,0.8,0.86),pole);
    col*=0.94+0.1*fbm(vec3(p.x,p.y*st,p.z)*6.0+seed,4);
    // 띠 경계의 작은 소용돌이(흰 타원)
    { vec3 q=p*vec3(9.0,18.0,9.0)+seed; vec3 c=floor(q); float ov=0.0;
      for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) for(int z=-1;z<=1;z++){
        vec3 cc=c+vec3(float(x),float(y),float(z)); vec3 r=hash33(cc); if(r.z>(kind==3?0.22:0.08)) continue;
        vec3 cp=cc+0.25+0.5*hash33(cc+5.3); float d=length((q-cp)*vec3(0.8,1.6,0.8));
        ov=max(ov,(1.0-smoothstep(0.18,0.3,d+0.05*snoise(q*3.0)))*(0.5+0.5*r.x)); }
      col=mix(col,mix(c1,vec3(1.0,0.97,0.92),0.6),ov*0.7*(1.0-smoothstep(0.75,0.9,abs(lat)))); }
    if(kind==3){ // 대적점
      float lon=lonOf(p);
      vec2 d=vec2((lon-0.9)*cos(-0.38)*1.0, (lat+0.38)*2.3);
      float sw=fbm(vec3(d*6.0,seed),3)*0.15;
      float r=length(d)+sw;
      float spot=1.0-smoothstep(0.07,0.12,r);
      col=mix(col,vec3(0.78,0.38,0.24),spot*0.85);
      col=mix(col,vec3(0.95,0.88,0.78),smoothstep(0.12,0.135,r)*(1.0-smoothstep(0.135,0.17,r))*0.5);
    }
  } else if(kind==5){ // 천왕성·해왕성
    float lat=p.y; float y=lat+bandWarp(p,7.0)*0.5;
    float b=sin(y*14.0)*0.5+0.5;
    col=mix(c1,c2,b*0.5+0.25*fbm(vec3(p.x,p.y*7.0,p.z)*3.0+seed,4));
    if(seed>50.0){ // 해왕성: 큰 어두운 점 + 흰 구름 줄
      float lon=lonOf(p); vec2 d=vec2(lon+0.6,(lat+0.32)*2.2); float r=length(d);
      col=mix(col,c3,(1.0-smoothstep(0.09,0.14,r))*0.8);
      float cir=smoothstep(0.55,0.8,fbm(vec3(p.x*1.0,p.y*18.0,p.z)*2.0+seed,4));
      col=mix(col,vec3(0.92,0.96,1.0),cir*smoothstep(0.1,0.0,abs(lat+0.2)-0.1)*0.8);
    } else {
      col=mix(col,c3,smoothstep(0.55,0.95,lat)*0.35);
    }
  } else if(kind==6){ // 이오: 화산
    float n=fbm(sp*3.0,6);
    col=mix(c1,c2,smoothstep(-0.2,0.6,n));
    vec3 q=p*6.0; vec3 c=floor(q); float v=0.0; float ring=0.0;
    for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) for(int z=-1;z<=1;z++){ vec3 cc=c+vec3(float(x),float(y),float(z)); vec3 r=hash33(cc); if(r.z>0.4) continue; vec3 cp=cc+0.2+0.6*hash33(cc+3.1); float d=length(q-cp); v=max(v,1.0-smoothstep(0.04,0.12,d)); ring=max(ring,exp(-pow((d-0.3*r.x-0.15)*10.0,2.0))); }
    col=mix(col,vec3(0.75,0.28,0.12),ring*0.5); col=mix(col,vec3(0.12,0.08,0.05),v);
    col=mix(col,c3,smoothstep(0.5,0.9,fbm(sp*8.0,3))*0.4);
  } else if(kind==7){ // 유로파·엔켈라두스: 얼음 + 갈라진 줄
    float n=fbm(sp*2.0,5);
    col=mix(c1,c2,smoothstep(0.1,0.7,n)*0.5);
    float l1=1.0-smoothstep(0.0,0.025,abs(snoise(p*2.5+seed+fbm(p*4.0,3)*0.3)));
    float l2=1.0-smoothstep(0.0,0.02,abs(snoise(p*5.0+seed*1.7)));
    col=mix(col,c3,clamp(l1*0.75+l2*0.45,0.0,0.85));
    h=-(l1+l2)*0.3;
    if(seed>300.0){ float st=smoothstep(-0.65,-0.8,p.y)*(1.0-smoothstep(0.0,0.02,abs(sin(lonOf(p)*2.0+p.y*6.0)*0.25))); col=mix(col,vec3(0.55,0.8,0.95),st*0.7); }
  } else if(kind==8){ // 가니메데·칼리스토: 어두운/밝은 지대 + 크레이터
    float n=fbm(sp*1.8,6);
    h=craters(p,6.0,0.5)*0.5+craters(p,14.0,0.6)*0.3+n*0.15;
    col=mix(c1,c2,smoothstep(-0.1,0.25,n)); col=mix(col,c3,clamp(h,0.0,0.5));
    col*=0.85+0.25*clamp(h+0.4,0.0,1.0);
  } else if(kind==9){ // 타이탄: 주황 안개
    float n=fbm(vec3(p.x,p.y*3.0,p.z)*2.0+seed,4);
    col=mix(c1,c2,0.5+0.3*n+0.2*p.y);
  }
  if(wantHeight==1){ gl_FragColor=vec4(vec3(clamp(h*0.5+0.5,0.0,1.0)),1.0); return; }
  gl_FragColor=vec4(pow(clamp(col,0.0,1.0),vec3(2.2)),1.0);
}`;

// kind, seed, c1, c2, c3, bump
const LOOKS = {
  mercury: [0, 11, '#a09a92', '#6d665f', '#c9c2b8', 3.0],
  venus: [1, 21, '#e8c98a', '#b98d4a', '#f6e6bd', 0],
  mars: [2, 31, '#c1643a', '#6e3420', '#d99566', 2.0],
  jupiter: [3, 41, '#efe2c8', '#b9865a', '#8f5b3c', 0],
  saturn: [4, 51, '#eedcaf', '#cfae74', '#a88a5c', 0],
  uranus: [5, 9, '#9fe1e8', '#7fcbd6', '#d8f6f6', 0],
  neptune: [5, 61, '#3e66e0', '#2a49b8', '#16245e', 0],
  io: [6, 71, '#f0d64e', '#d29a2e', '#fff6b0', 0],
  europa: [7, 81, '#f0ebe2', '#d9cbb4', '#9a5f3a', 1.2],
  enceladus: [7, 391, '#f8fbff', '#dfe8f0', '#9fc0d8', 1.2],
  ganymede: [8, 101, '#6f665c', '#b0a89c', '#d8d2c8', 2.2],
  callisto: [8, 111, '#4e463e', '#7c7266', '#c9c0b4', 2.4],
  titan: [9, 121, '#d99a45', '#b8742e', '#e9bb6a', 0],
  phobos: [0, 131, '#8a7e72', '#5e554c', '#a89b8c', 3.0],
  deimos: [0, 141, '#9a8e80', '#6a6056', '#b6aa9a', 3.0],
  rhea: [0, 151, '#cfcac2', '#9c968e', '#efeae2', 2.4],
  titania: [0, 161, '#b7aba0', '#857a70', '#d6ccc0', 2.4],
  oberon: [0, 171, '#a49486', '#6e6258', '#c8b8a8', 2.4],
  triton: [7, 181, '#e8d6d0', '#c9aaa0', '#8f6f68', 1.0],
  moon: [0, 77, '#c9ccd2', '#8a8f98', '#eceef2', 2.4]
};
const BIG = new Set(['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']);
const ATMO = {
  earth: ['#6cb8ff', 1.12, 1.1],
  venus: ['#ffe3a8', 1.07, 0.8],
  mars: ['#ff9a6a', 1.04, 0.5],
  jupiter: ['#f2dcc0', 1.05, 0.45],
  saturn: ['#f3e2b8', 1.05, 0.45],
  uranus: ['#bff4ff', 1.05, 0.45],
  neptune: ['#7fa6ff', 1.05, 0.45],
  titan: ['#ffb45e', 1.09, 0.9]
};
const EARTH_TEX = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/textures/planets/';

// 토성 고리 밀도(반지름 = 토성 반지름 배수). 고리 그림·고리 그림자에 같이 씀
const RING_DENSITY = /* glsl */ `
float ringDensity(float r){
  if(r<1.35||r>2.45) return 0.0;
  float d=0.0;
  d+=smoothstep(1.35,1.42,r)*(1.0-smoothstep(1.52,1.56,r))*0.28;                 // C 고리(옅음)
  d+=smoothstep(1.53,1.58,r)*(1.0-smoothstep(1.93,1.95,r))*(0.85+0.15*sin(r*90.0)); // B 고리(가장 밝음)
  d+=smoothstep(2.02,2.04,r)*(1.0-smoothstep(2.36,2.42,r))*0.62;                 // A 고리
  d*=1.0-(1.0-smoothstep(0.0,0.012,abs(r-2.29)))*0.85;                            // 엥케 간극
  d*=0.82+0.18*sin(r*260.0)*sin(r*57.0);                                          // 가는 고리 결
  return clamp(d,0.0,1.0);
}`;

export function createPlanetLook({ renderer, bodyEntries, lite }) {
  const small = lite || matchMedia('(pointer: coarse)').matches;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { kind: { value: 0 }, seed: { value: 0 }, wantHeight: { value: 0 }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() }, c3: { value: new THREE.Color() } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
    fragmentShader: BAKE_FRAG,
    depthTest: false,
    depthWrite: false
  }));
  quad.frustumCulled = false;
  const bakeScene = new THREE.Scene();
  bakeScene.add(quad);
  const bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const targets = [];

  function bake(look, w, height) {
    const rt = new THREE.WebGLRenderTarget(w, w / 2, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false
    });
    rt.texture.wrapS = THREE.RepeatWrapping;
    rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const u = quad.material.uniforms;
    u.kind.value = look[0];
    u.seed.value = look[1];
    u.c1.value.set(look[2]); u.c2.value.set(look[3]); u.c3.value.set(look[4]);
    u.c1.value.convertLinearToSRGB(); u.c2.value.convertLinearToSRGB(); u.c3.value.convertLinearToSRGB(); // Color.set 이 선형으로 바꿔 넣으니 원래 sRGB 값으로 되돌림
    u.wantHeight.value = height ? 1 : 0;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.render(bakeScene, bakeCam);
    renderer.setRenderTarget(prev);
    targets.push(rt);
    return rt.texture;
  }

  const geoHi = new THREE.SphereGeometry(1, small ? 64 : 128, small ? 48 : 96);
  const baked = new Map();
  const updaters = [];

  // --- 행성·위성 표면 ---
  for (const [id, look] of Object.entries(LOOKS)) {
    const entry = bodyEntries.get(id);
    if (!entry) continue;
    if (lite && !BIG.has(id)) continue; // TV: 작은 위성은 원래 그림 그대로(굽는 시간·메모리 아낌)
    const w = BIG.has(id) ? (small ? 512 : 1024) : 512;
    const map = bake(look, w, false);
    baked.set(id, map);
    if (id === 'moon') continue; // 달은 사진을 먼저 써 보고, 실패하면 구운 것
    const mat = entry.mesh.material;
    if (mat.map && mat.map !== map) mat.map.dispose();
    mat.map = map;
    mat.color.set(0xffffff);
    if (look[5] > 0) {
      mat.bumpMap = bake(look, Math.min(w, small ? 512 : 1024), true);
      mat.bumpScale = look[5];
    }
    mat.roughness = id === 'venus' || look[0] >= 3 ? 0.95 : 0.9;
    mat.needsUpdate = true;
    if (BIG.has(id)) entry.mesh.geometry = geoHi;
  }

  // --- 지구·달: 사진 지도 + 밤 불빛 ---
  const loader = new THREE.TextureLoader();
  const earth = bodyEntries.get('earth');
  if (earth) {
    const mat = earth.mesh.material;
    earth.mesh.geometry = geoHi;
    loader.load(`${EARTH_TEX}earth_atmos_2048.jpg`, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (mat.map && mat.map !== t) mat.map.dispose(); mat.map = t; mat.needsUpdate = true; });
    loader.load(`${EARTH_TEX}earth_specular_2048.jpg`, (t) => { mat.roughnessMap = t; mat.roughness = 1; mat.needsUpdate = true; });
    loader.load(`${EARTH_TEX}earth_lights_2048.png`, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap = t; mat.emissive.set(0xffd9a0); mat.emissiveIntensity = 1.6; mat.needsUpdate = true;
    });
    // 밤 쪽에만 불빛, 바다(반사 지도 밝은 곳)는 매끈하게
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNorm;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos=(modelMatrix*vec4(transformed,1.0)).xyz; vWNorm=normalize(mat3(modelMatrix)*objectNormal);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNorm;')
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
  roughnessFactor = mix(0.86, 0.46, texture2D(roughnessMap, vRoughnessMapUv).g);
#endif`)
        .replace('#include <opaque_fragment>', `{ float sd=dot(normalize(vWNorm), normalize(-vWPos));
  outgoingLight += vec3(1.0,0.42,0.14)*exp(-pow((sd-0.02)*14.0,2.0))*0.022; } // 낮과 밤 경계의 노을빛
#include <opaque_fragment>`)
        .replace('#include <emissivemap_fragment>', `#ifdef USE_EMISSIVEMAP
  float sunSide = dot(normalize(vWNorm), normalize(-vWPos));
  totalEmissiveRadiance *= texture2D(emissiveMap, vEmissiveMapUv).rgb * smoothstep(0.08, -0.2, sunSide);
#endif`);
    };
    mat.customProgramCacheKey = () => 'earth-look';
    if (earth.cloudsMesh) {
      earth.cloudsMesh.geometry = geoHi;
      loader.load(`${EARTH_TEX}earth_clouds_1024.png`, (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        const cm = earth.cloudsMesh.material;
        if (cm.map && cm.map !== t) cm.map.dispose();
        cm.map = t; cm.color.set(0xffffff); cm.opacity = 0.9; cm.needsUpdate = true;
      });
    }
  }
  const moon = bodyEntries.get('moon');
  if (moon) {
    const mat = moon.mesh.material;
    // 빛 지도도 같은 그림: 평소엔 빛이 0이라 티가 안 나고, 월식 때 붉은 빛이 표면 무늬를 따라 보임
    loader.load(`${EARTH_TEX}moon_1024.jpg`, (t) => { t.colorSpace = THREE.SRGBColorSpace; if (mat.map && mat.map !== baked.get('moon') && mat.map !== t) mat.map.dispose(); mat.map = t; mat.emissiveMap = t; mat.color.set(0xffffff); mat.needsUpdate = true; },
      undefined, () => { const prev = mat.map; mat.map = baked.get('moon'); mat.emissiveMap = mat.map; if (prev && prev !== mat.map) prev.dispose(); mat.needsUpdate = true; });
    mat.roughness = 0.95;
  }

  // --- 그림자 맵: 일식·월식에 필요한 지구·달만 ---
  for (const [id, e] of bodyEntries) {
    if (e.data.type === 'star') continue;
    const keep = id === 'earth' || id === 'moon';
    e.mesh.castShadow = keep;
    e.mesh.receiveShadow = keep;
  }

  // --- 대기 테두리 빛 (해 쪽만 밝게) ---
  const atmoGeo = new THREE.SphereGeometry(1, 64, 48);
  for (const [id, [color, scale, power]] of Object.entries(ATMO)) {
    const e = bodyEntries.get(id);
    if (!e) continue;
    const m = new THREE.ShaderMaterial({
      uniforms: { glow: { value: new THREE.Color(color) }, power: { value: power }, kLimb: { value: Math.sqrt(1 - 1 / (scale * scale)) } },
      vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
      // 뒷면 껍질: 행성 가장자리에서 가장 밝고 바깥으로 갈수록 옅어지는 안개
      fragmentShader: `uniform vec3 glow; uniform float power; uniform float kLimb; varying vec3 vN; varying vec3 vW;
        void main(){ vec3 V=normalize(cameraPosition-vW); vec3 N=normalize(vN); vec3 L=normalize(-vW);
          float k=clamp(-dot(N,V)/kLimb,0.0,1.0); float f=pow(k,2.2)*0.9;
          float lit=smoothstep(-0.45,0.35,dot(N,L));
          gl_FragColor=vec4(glow*f*lit*power, 1.0); }`,
      transparent: true,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    if (id === 'earth' && e.atmosphereMesh) e.atmosphereMesh.material.visible = false; // 예전 테두리는 끄고 새 껍질로
    const shell = new THREE.Mesh(atmoGeo, m);
    shell.scale.setScalar(scale);
    shell.raycast = () => {};
    e.mesh.add(shell);
  }

  // --- 토성 고리: 카시니 간극 + 행성 그림자 / 토성에 드리운 고리 그림자 ---
  const saturn = bodyEntries.get('saturn');
  if (saturn && saturn.ringMesh) {
    const ringU = { planetC: { value: new THREE.Vector3() }, planetR: { value: 1 }, ringN: { value: new THREE.Vector3(0, 1, 0) } };
    const ringMat = new THREE.ShaderMaterial({
      uniforms: ringU,
      vertexShader: `varying vec3 vW; varying float vR; void main(){ vR=length(position.xy); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform vec3 planetC; uniform float planetR; uniform vec3 ringN; varying vec3 vW; varying float vR;
        ${RING_DENSITY}
        void main(){ float d=ringDensity(vR); if(d<0.01) discard;
          vec3 L=normalize(-vW); float t=dot(planetC-vW,L); float miss=length(vW+L*t-planetC);
          float shade = t>0.0 ? smoothstep(planetR*0.97, planetR*1.03, miss) : 1.0;
          vec3 base=mix(vec3(0.7,0.62,0.52), vec3(1.0,0.93,0.78), smoothstep(1.5,1.75,vR));
          base=mix(base, vec3(0.9,0.84,0.74), smoothstep(2.0,2.1,vR));
          vec3 V=normalize(cameraPosition-vW);
          float back = dot(L,ringN)*dot(V,ringN) < 0.0 ? 0.55 : 1.0; // 해 반대편에서 보면 비쳐 보이는 빛만
          gl_FragColor=vec4(base*(0.1+0.9*shade)*back, sqrt(d)*0.96); }`,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ringGeo = new THREE.RingGeometry(1.35, 2.45, small ? 128 : 256, 1);
    saturn.ringMesh.geometry?.dispose();
    saturn.ringMesh.material?.map?.dispose();
    saturn.ringMesh.material?.dispose();
    saturn.ringMesh.geometry = ringGeo;
    saturn.ringMesh.material = ringMat;
    saturn.ringMesh.castShadow = false;
    saturn.ringMesh.receiveShadow = false;

    const sat = { ringC: { value: new THREE.Vector3() }, ringN: { value: new THREE.Vector3(0, 1, 0) }, ringScale: { value: 1 } };
    const smat = saturn.mesh.material;
    smat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, sat);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos=(modelMatrix*vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWPos; uniform vec3 ringC; uniform vec3 ringN; uniform float ringScale;\n${RING_DENSITY}`)
        .replace('#include <opaque_fragment>', `{ vec3 L=normalize(-vWPos); float dn=dot(L,ringN);
          if(abs(dn)>1e-4){ float t=dot(ringC-vWPos,ringN)/dn; if(t>0.0){ float r=length(vWPos+L*t-ringC)/ringScale; outgoingLight*=1.0-ringDensity(r)*0.75; } } }
#include <opaque_fragment>`);
    };
    smat.customProgramCacheKey = () => 'saturn-look';
    smat.needsUpdate = true;
    const tmpQ = new THREE.Quaternion();
    updaters.push(() => {
      saturn.mesh.getWorldPosition(ringU.planetC.value);
      const s = saturn.mesh.getWorldScale(new THREE.Vector3()).x;
      ringU.planetR.value = s;
      sat.ringC.value.copy(ringU.planetC.value);
      sat.ringScale.value = s;
      saturn.tiltGroup.getWorldQuaternion(tmpQ);
      sat.ringN.value.set(0, 1, 0).applyQuaternion(tmpQ);
      ringU.ringN.value.copy(sat.ringN.value);
    });
  }

  // --- 천왕성·해왕성의 가는 고리: 회색 띠 대신 가느다란 여러 줄 ---
  for (const e of bodyEntries.values()) {
    if (!e.data.hasThinRing || !e.ringMesh) continue;
    e.ringMesh.material = new THREE.ShaderMaterial({
      vertexShader: 'varying float vR; void main(){ vR=length(position.xy); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying float vR;
        float line(float r,float c,float w){ return 1.0-smoothstep(0.0,w,abs(r-c)); }
        void main(){ float a=line(vR,1.44,0.006)*0.35+line(vR,1.49,0.006)*0.3+line(vR,1.53,0.007)*0.35+line(vR,1.62,0.014)*0.85;
          if(a<0.01) discard; gl_FragColor=vec4(vec3(0.78,0.84,0.9),a*0.75); }`,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    e.ringMesh.geometry = new THREE.RingGeometry(1.4, 1.65, small ? 96 : 192, 1);
  }

  // --- 태양: 끓는 표면 + 가장자리 어두워짐 ---
  const sun = bodyEntries.get('sun');
  const sunU = { time: { value: 0 } };
  if (sun) {
    sun.mesh.geometry = geoHi;
    sun.mesh.material = new THREE.ShaderMaterial({
      uniforms: sunU,
      vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vW; void main(){ vP=position; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform float time; varying vec3 vP; varying vec3 vN; varying vec3 vW;
        ${NOISE}
        void main(){ vec3 p=normalize(vP);
          float g=fbm(p*9.0+vec3(0.0,time*0.03,time*0.02),${small ? 3 : 5});
          float c=fbm(p*2.2-vec3(time*0.01),3);
          float cell=pow(1.0-abs(snoise(p*26.0+time*0.05)),3.0);
          float mu=max(dot(normalize(vN),normalize(cameraPosition-vW)),0.0);
          vec3 col=mix(vec3(1.0,0.55,0.12),vec3(1.0,0.86,0.45),0.55+0.35*g+0.15*cell);
          col=mix(col,vec3(1.0,0.97,0.8),smoothstep(0.35,0.8,g+0.2*c)*0.6);
          float spot=smoothstep(0.62,0.72,fbm(p*3.0+11.0,3));
          col*=1.0-spot*0.55;
          col*=0.42+0.58*pow(mu,0.45);
          gl_FragColor=vec4(col,1.0); }`
    });
    // 평면 빛 스프라이트는 화면 가장자리에서 원이 두 겹으로 보여서, 구 모양 빛 껍질(코로나)로 바꿈
    for (const c of sun.mesh.children) if (c.isSprite) c.visible = false;
    const CORONA = 1.6;
    const corona = new THREE.Mesh(atmoGeo, new THREE.ShaderMaterial({
      uniforms: { kLimb: { value: Math.sqrt(1 - 1 / (CORONA * CORONA)) }, time: sunU.time },
      vertexShader: `varying vec3 vN; varying vec3 vW; varying vec3 vC; varying float vRad; void main(){ vC=modelMatrix[3].xyz; vRad=length(modelMatrix[0].xyz); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform float kLimb; uniform float time; varying vec3 vN; varying vec3 vW; varying vec3 vC; varying float vRad;
        void main(){ vec3 V=normalize(cameraPosition-vW); float k=clamp(-dot(normalize(vN),V)/kLimb,0.0,1.0);
          float a=pow(k,4.0)*0.42+pow(k,14.0)*0.45;
          float cd=length(cameraPosition-vC);
          a*=smoothstep(vRad*1.02,vRad*1.3,cd); // 빛 껍질 안으로 들어가면 화면 전체가 뿌옇게 되지 않게
          vec3 col=mix(vec3(1.0,0.5,0.12),vec3(1.0,0.85,0.55),pow(k,6.0));
          gl_FragColor=vec4(col*a,1.0); }`,
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    corona.scale.setScalar(CORONA);
    corona.raycast = () => {};
    sun.mesh.add(corona);
  }

  let t = 0;
  return {
    bakedMap: (id) => baked.get(id) || null,
    update(dt) {
      t += dt;
      sunU.time.value = t;
      for (const u of updaters) u();
    }
  };
}

// 소행성: 각진 12면체 대신 울퉁불퉁한 감자 모양 바위
export function createRockGeometry() {
  const base = new THREE.IcosahedronGeometry(1, 2);
  base.deleteAttribute('normal');
  base.deleteAttribute('uv');
  const g = mergeVertices(base); // 꼭짓점을 합쳐야 부드럽게 음영이 짐
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const bump = (x, y, z) => Math.sin(x * 3.1 + y * 1.7) * 0.5 + Math.sin(y * 4.3 - z * 2.2) * 0.3 + Math.sin(z * 5.7 + x * 3.9) * 0.2;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(1 + bump(v.x, v.y, v.z) * 0.22);
    v.x *= 1.25;
    v.z *= 0.85;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// 밤하늘: 은하수 띠(먼지 띠·은하 중심 밝음) + 크기·색이 다른 둥근 별. 카메라를 따라다녀서 끝이 안 보임
export function createSky(scene, lite) {
  const group = new THREE.Group();
  group.renderOrder = -10;
  // 은하면은 황도면과 약 60도 기울어 있음
  const galN = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(60)).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.9).normalize();
  const galC = new THREE.Vector3(1, 0, 0).projectOnPlane(galN).normalize(); // 은하 중심 쪽
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { galN: { value: galN }, galC: { value: galC } },
    vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position=vec4(p.xy,p.w*0.99995,p.w); }',
    fragmentShader: `uniform vec3 galN; uniform vec3 galC; varying vec3 vD;
      ${NOISE}
      void main(){ vec3 d=normalize(vD);
        float b=dot(d,galN);
        float core=pow(max(dot(d,galC),0.0),3.0);
        float n=fbm(d*3.0,${lite ? 3 : 5});
        float n2=fbm(d*9.0+4.0,${lite ? 2 : 4});
        float width=0.16+0.08*n+0.12*core;
        float band=exp(-pow(b/width,2.0));
        float dust=smoothstep(0.05,0.45,n2+0.25*n)*exp(-pow((b+0.02*n)/0.05,2.0));
        float glow=band*(0.55+0.45*n)*(1.0-dust*0.75)*(0.6+1.1*core);
        vec3 col=mix(vec3(0.42,0.48,0.72),vec3(0.95,0.82,0.62),core*0.8+0.2*n);
        col*=glow*0.16;
        // 아주 옅은 성운 빛
        col+=vec3(0.25,0.08,0.18)*smoothstep(0.45,0.9,fbm(d*1.6+9.0,3))*0.035;
        col+=vec3(0.05,0.12,0.22)*smoothstep(0.5,0.95,fbm(d*1.3-5.0,3))*0.03;
        gl_FragColor=vec4(col,1.0); }`,
    side: THREE.BackSide,
    depthWrite: false
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 64, 32), skyMat);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  group.add(sky);

  // 별: 은하수 쪽에 더 많이, 밝은 별은 드물게
  const N = lite ? 3500 : 9000;
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const tw = new Float32Array(N);
  const tints = ['#ffffff', '#fff1d6', '#cfe0ff', '#ffd9a8', '#b9ccff', '#ffe4c4'].map((c) => new THREE.Color(c));
  const v = new THREE.Vector3();
  let i = 0;
  while (i < N) {
    v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
    const l = v.length();
    if (l > 1 || l < 0.01) continue;
    v.divideScalar(l);
    const b = Math.abs(v.dot(galN));
    if (Math.random() > 0.35 + 0.65 * Math.exp(-(b * b) / 0.03)) continue; // 은하수 근처일수록 많이
    pos[i * 3] = v.x * 900; pos[i * 3 + 1] = v.y * 900; pos[i * 3 + 2] = v.z * 900;
    const m = Math.pow(Math.random(), 6); // 대부분 어두운 별
    const c = tints[(Math.random() * tints.length) | 0];
    const br = 0.35 + 0.65 * Math.random();
    col[i * 3] = c.r * br; col[i * 3 + 1] = c.g * br; col[i * 3 + 2] = c.b * br;
    size[i] = 1.2 + m * 5.5;
    tw[i] = Math.random() * 6.28;
    i++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  g.setAttribute('tw', new THREE.BufferAttribute(tw, 1));
  const starU = { time: { value: 0 }, pr: { value: Math.min(window.devicePixelRatio || 1, 2) } };
  const stars = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: starU,
    vertexShader: `attribute float size; attribute float tw; uniform float time; uniform float pr; varying vec3 vC;
      void main(){ vC=color*(0.85+0.15*sin(time*1.3+tw*7.0)); vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position=vec4(p.xy,p.w*0.99995,p.w); gl_PointSize=size*pr; }`,
    fragmentShader: `varying vec3 vC; void main(){ vec2 q=gl_PointCoord-0.5; float d=length(q)*2.0; float a=exp(-d*d*4.0); if(a<0.02) discard; gl_FragColor=vec4(vC*a,1.0); }`,
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  }));
  stars.renderOrder = -9;
  stars.frustumCulled = false;
  group.add(stars);
  scene.add(group);
  return {
    update(dt, camera) {
      starU.time.value += dt;
      group.position.copy(camera.position);
    }
  };
}

// 혜성 꼬리 두 개: 곧고 푸른 이온 꼬리 + 넓고 하얀 먼지 꼬리. 가장자리·끝이 부드럽게 사라짐(+Z 쪽으로 뻗음)
export function createCometTails() {
  const group = new THREE.Group();
  const u = { strength: { value: 0.5 }, time: { value: 0 } };
  const make = (len, rNear, rFar, color, tilt, streaks) => {
    const geo = new THREE.CylinderGeometry(rFar, rNear, len, 32, 16, true);
    geo.translate(0, len / 2, 0);
    geo.rotateX(Math.PI / 2);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...u, color: { value: new THREE.Color(color) }, len: { value: len }, streaks: { value: streaks } },
      vertexShader: `varying float vT; varying vec3 vN; varying vec3 vW; varying float vA;
        uniform float len;
        void main(){ vT=position.z/len; vA=atan(position.y,position.x); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform vec3 color; uniform float strength; uniform float time; uniform float streaks;
        varying float vT; varying vec3 vN; varying vec3 vW; varying float vA;
        void main(){ vec3 V=normalize(cameraPosition-vW);
          float edge=0.25+0.75*pow(abs(dot(normalize(vN),V)),1.2);
          float fade=pow(1.0-clamp(vT,0.0,1.0),1.6)*smoothstep(0.0,0.06,vT);
          float s=1.0-streaks+streaks*(0.6+0.4*sin(vA*9.0+vT*6.0-time*0.8))*(0.7+0.3*sin(vA*23.0-vT*11.0));
          gl_FragColor=vec4(color*edge*fade*s*strength*1.6,1.0); }`,
      side: THREE.DoubleSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, m);
    mesh.rotation.y = tilt;
    mesh.raycast = () => {};
    return mesh;
  };
  group.add(make(16, 0.12, 1.0, '#6fc8ff', 0, 0.7));     // 이온 꼬리
  group.add(make(10, 0.25, 2.4, '#fff2d8', 0.22, 0.25)); // 먼지 꼬리
  return {
    group,
    set(scale, strength, dt = 0) {
      group.scale.set(1, 1, scale);
      u.strength.value = strength;
      u.time.value += dt;
    }
  };
}


// 명왕성 표면 (뉴호라이즌스 사진 기준): 연한 베이지 바탕 + 적도의 검붉은 띠(크툴루) + 하얀 하트(톰보 지역) + 작은 구덩이
export function createPlutoTexture() {
  const W = 1024;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  let seed = 4321;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#cdb69a';
  g.fillRect(0, 0, W, H);
  // 위도별 색 (극지방은 더 밝고 노르스름, 중위도는 살구색)
  const lat = g.createLinearGradient(0, 0, 0, H);
  lat.addColorStop(0, 'rgba(236, 222, 196, 0.85)');
  lat.addColorStop(0.3, 'rgba(206, 170, 132, 0.25)');
  lat.addColorStop(0.5, 'rgba(180, 140, 110, 0.15)');
  lat.addColorStop(0.75, 'rgba(206, 176, 140, 0.25)');
  lat.addColorStop(1, 'rgba(120, 100, 90, 0.6)');
  g.fillStyle = lat;
  g.fillRect(0, 0, W, H);
  // 얼룩덜룩한 지형
  for (let i = 0; i < 1400; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 2 + rnd() * 14;
    const l = 45 + rnd() * 30;
    g.fillStyle = `hsla(${24 + rnd() * 14}, ${25 + rnd() * 25}%, ${l}%, 0.18)`;
    g.beginPath();
    g.ellipse(x, y, r * 1.6, r, 0, 0, Math.PI * 2);
    g.fill();
  }
  // 적도의 검붉은 고래 모양 띠 (크툴루 지역) — 하트 왼쪽으로 길게
  const belt = (x0, x1, y, h) => {
    for (let x = x0; x < x1; x += 6) {
      const k = (x - x0) / (x1 - x0);
      const hh = h * Math.sin(Math.PI * Math.min(1, k * 1.3)) * (0.7 + 0.3 * rnd());
      g.fillStyle = `rgba(${78 + rnd() * 20}, ${34 + rnd() * 10}, ${24 + rnd() * 8}, 0.55)`;
      g.beginPath();
      g.ellipse(x, y + Math.sin(k * 7) * 8, 10, Math.max(4, hh), 0, 0, Math.PI * 2);
      g.fill();
    }
  };
  belt(W * 0.08, W * 0.5, H * 0.56, 40);
  belt(W * 0.72, W * 0.98, H * 0.55, 22);
  // 하트 (톰보 지역): 왼쪽 큰 엽(스푸트니크 평원, 가장 하얗고 매끈) + 오른쪽 작은 엽
  const hx = W * 0.6;
  const hy = H * 0.47;
  const lobe = (cx, cy, rx, ry, a) => {
    const grd = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
    grd.addColorStop(0, `rgba(252, 248, 238, ${a})`);
    grd.addColorStop(0.75, `rgba(240, 232, 214, ${a * 0.9})`);
    grd.addColorStop(1, 'rgba(240, 232, 214, 0)');
    g.fillStyle = grd;
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  };
  lobe(hx - 34, hy - 6, 62, 70, 0.95);
  lobe(hx + 42, hy - 10, 56, 58, 0.75);
  lobe(hx + 2, hy + 40, 40, 44, 0.85);
  // 스푸트니크 평원의 얼음 다각형 무늬
  g.strokeStyle = 'rgba(200, 186, 160, 0.35)';
  g.lineWidth = 1;
  for (let i = 0; i < 60; i++) {
    const x = hx - 70 + rnd() * 80;
    const y = hy - 60 + rnd() * 120;
    g.beginPath();
    g.arc(x, y, 6 + rnd() * 8, 0, Math.PI * 2);
    g.stroke();
  }
  // 작은 구덩이
  for (let i = 0; i < 260; i++) {
    const x = rnd() * W;
    const y = H * 0.1 + rnd() * H * 0.8;
    if (Math.hypot(x - hx, y - hy) < 70) continue;
    const r = 1.5 + rnd() * rnd() * 9;
    g.fillStyle = 'rgba(70, 50, 40, 0.28)';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255, 246, 230, 0.2)';
    g.beginPath();
    g.arc(x - r * 0.3, y - r * 0.3, r * 0.6, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
