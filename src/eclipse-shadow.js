// 🌑 개기일식 달 그림자 (클로드): 어린이 크기 태양계에선 실제 그림자(그림자 맵)가 거의 안 보이고 TV 는 그림자 맵이 꺼져 있음.
// 해→달 방향으로 지구 표면에 짙은 본그림자 + 흐린 반그림자 동그라미를 직접 그려 줌. 달이 움직이면 그림자도 지구 위를 지나감.
import * as THREE from 'three';

export function createEclipseShadow(scene) {
  const uniforms = {
    uSun: { value: new THREE.Vector3() },
    uMoon: { value: new THREE.Vector3() },
    uMoonR: { value: 0.3 },
    uOpacity: { value: 0 }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 vW;
      varying vec3 vN;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform vec3 uSun;
      uniform vec3 uMoon;
      uniform float uMoonR;
      uniform float uOpacity;
      varying vec3 vW;
      varying vec3 vN;
      void main() {
        vec3 axis = normalize(uMoon - uSun);
        vec3 v = vW - uMoon;
        float along = dot(v, axis);
        float perp = length(v - axis * along);
        // 해를 마주 보는 쪽 표면에만 (달 뒤쪽)
        float facing = smoothstep(0.0, 0.2, dot(normalize(vN), -axis)) * step(0.0, along);
        float umbra = 1.0 - smoothstep(uMoonR * 0.55, uMoonR * 0.8, perp);
        float pen = 1.0 - smoothstep(uMoonR * 0.8, uMoonR * 2.4, perp);
        float a = (umbra * 0.88 + pen * 0.45) * facing * uOpacity;
        if (a < 0.003) discard;
        gl_FragColor = vec4(0.0, 0.0, 0.02, min(a, 0.92));
      }`,
    transparent: true,
    depthWrite: false
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), mat);
  mesh.name = 'EclipseMoonShadow';
  mesh.renderOrder = 5;
  mesh.visible = false;
  mesh.userData.noCollision = true;
  mesh.raycast = () => {};
  scene.add(mesh);
  const tmp = new THREE.Vector3();

  return {
    // on 이면 earth/moon 메시 기준으로 그림자 갱신
    update(on, earthMesh, moonMesh, sunPos, dt = 0.016) {
      const target = on && earthMesh && moonMesh ? 1 : 0;
      // 그림자 맵으로 생긴 달 그림자는 계단처럼 깨져 보임: 일식 동안엔 달이 그림자 맵에 안 찍히게 하고 이 그림자만 씀
      if (moonMesh) {
        if (moonMesh.userData.eclipseCast === undefined) moonMesh.userData.eclipseCast = moonMesh.castShadow;
        moonMesh.castShadow = target ? false : moonMesh.userData.eclipseCast;
      }
      uniforms.uOpacity.value += (target - uniforms.uOpacity.value) * Math.min(1, dt * 3);
      mesh.visible = uniforms.uOpacity.value > 0.01 && Boolean(earthMesh && moonMesh);
      if (!mesh.visible) return;
      earthMesh.getWorldPosition(mesh.position);
      if (!earthMesh.geometry.boundingSphere) earthMesh.geometry.computeBoundingSphere();
      earthMesh.getWorldScale(tmp);
      // 구름층보다 살짝 바깥에 씌움
      mesh.scale.setScalar(earthMesh.geometry.boundingSphere.radius * tmp.x * 1.025);
      moonMesh.getWorldPosition(uniforms.uMoon.value);
      if (!moonMesh.geometry.boundingSphere) moonMesh.geometry.computeBoundingSphere();
      moonMesh.getWorldScale(tmp);
      uniforms.uMoonR.value = moonMesh.geometry.boundingSphere.radius * tmp.x;
      uniforms.uSun.value.copy(sunPos);
    }
  };
}
