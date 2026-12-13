import * as T from './vendor/three.module.min.js';
import { fleet, skiff } from './models.mjs';

const { sin, cos, PI } = Math;
const key = new T.Vector3(-.55,.74,.8).normalize();
const rim = new T.Vector3(1,.54,.16).normalize();

// WebGL can be unavailable in private tabs and embedded browsers. Use the
// same meshes and camera with a small flat-shaded depth buffer in that case.
function software(canvas) {
  const ctx = canvas.getContext('2d');
  let frame, depth;
  const mv = new T.Matrix4(), mvp = new T.Matrix4();
  const a = new T.Vector3(), b = a.clone(), c = a.clone(), normal = a.clone(), edge = a.clone();
  const paint = new T.Color();
  function render(scene,camera) {
    const w=canvas.width, h=canvas.height;
    if (frame?.width !== w || frame.height !== h) {
      frame=ctx.createImageData(w,h);
      depth=new Float32Array(w*h);
    }
    depth.fill(Infinity);
    const data=frame.data;
    data.fill(0);
    scene.traverseVisible(mesh => {
      if (!mesh.isMesh) return;
      mv.multiplyMatrices(camera.matrixWorldInverse,mesh.matrixWorld);
      mvp.multiplyMatrices(camera.projectionMatrix,mv);
      const {position,color}=mesh.geometry.attributes;
      for (let i=0;i<position.count;i+=3) {
        a.fromBufferAttribute(position,i);
        b.fromBufferAttribute(position,i+1);
        c.fromBufferAttribute(position,i+2);
        normal.subVectors(b,a).cross(edge.subVectors(c,a)).transformDirection(mv);
        if (normal.z < 0) normal.negate();
        const light=.36+1.03*Math.max(0,normal.dot(key));
        const sun=.9*Math.max(0,normal.dot(rim));
        paint.fromBufferAttribute(color,i).multiply(mesh.material.color);
        paint.r*=light+sun;
        paint.g*=light+sun*.58;
        paint.b*=light*1.16+sun*.18;
        paint.convertLinearToSRGB();
        for(const v of [a,b,c]) {
          v.applyMatrix4(mvp);
          v.x=(1+v.x)*w/2;
          v.y=(1-v.y)*h/2;
        }
        const left=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x)));
        const right=Math.min(w-1,Math.ceil(Math.max(a.x,b.x,c.x)));
        const top=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y)));
        const bottom=Math.min(h-1,Math.ceil(Math.max(a.y,b.y,c.y)));
        const dx=b.x-a.x,dy=b.y-a.y,ex=c.x-a.x,ey=c.y-a.y;
        const area=dx*ey-ex*dy;
        if (Math.abs(area)<1e-6) continue;
        for (let y=top;y<=bottom;y++) for (let x=left;x<=right;x++) {
          const u=((x-a.x)*ey-(y-a.y)*ex)/area;
          const v=((y-a.y)*dx-(x-a.x)*dy)/area;
          if (u<0 || v<0 || u+v>1) continue;
          const z=a.z+u*(b.z-a.z)+v*(c.z-a.z), j=y*w+x;
          if (z>=depth[j]) continue;
          depth[j]=z;
          data[j*4]=paint.r*255;
          data[j*4+1]=paint.g*255;
          data[j*4+2]=paint.b*255;
          data[j*4+3]=255*mesh.material.opacity;
        }
      }
    });
    ctx.putImageData(frame,0,0);
  }
  return {render};
}

function renderer(canvas) {
  const options={alpha:true, antialias:true};
  const context=canvas.getContext('webgl2',options) || canvas.getContext('webgl',options);
  if (!context) return software(canvas);
  const gl=new T.WebGLRenderer({canvas,context,...options});
  gl.setClearColor(0,0);
  return gl;
}

export function createView(canvas) {
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(37,1,1,3000);
  const display=renderer(canvas);
  const sun=new T.DirectionalLight(0xffbb77,2.9);
  const fill=new T.DirectionalLight(0xdceeff,3.1);
  fill.position.copy(key);
  sun.position.copy(rim);
  const flash=new T.PointLight(0xff8438,0,130,1);
  const blue=new T.PointLight(0x30afff,0,130,1);
  const hero=skiff(true), pilot=skiff(), assets=fleet();
  const pool=[];
  // Flybys stay well behind the action plane. They move faster as the
  // courier overtakes them and never share the aiming lanes' contrast.
  const flybys=[assets.satellite,assets.cargo,assets.rocks[1],assets.wreck,assets.cargo,
    null,assets.rocks[2],null].map(mesh=>{
    if(!mesh) return null;
    const item=mesh.clone();
    item.material=materialForDistance();
    scene.add(item);
    return item;
  });
  function materialForDistance() {
    return new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,color:0x879bcc,
      transparent:true,opacity:.54,depthWrite:false});
  }
  scene.add(new T.HemisphereLight(0xbfe2ff,0x9876a6,1.18),fill,sun,flash,blue,hero,pilot,assets.boss);
  let w,h,scale,bank=0,throttle=0,previousX=180,previousY=576,previousTick=-1;
  const variants = new WeakMap();
  const anchors=[new T.Vector3(),new T.Vector3(),new T.Vector3(),new T.Vector3()];

  function size(width,height,ratio) {
    w=width; h=height;
    const pixelRatio=display.setSize ? ratio : Math.min(1.45,ratio,1080/width);
    const x=Math.round(w*pixelRatio), y=Math.round(h*pixelRatio);
    if (canvas.width!==x || canvas.height!==y) {
      if (display.setSize) display.setSize(x,y,false);
      else { canvas.width=x; canvas.height=y; }
    }
    camera.aspect=w/h;
    camera.position.z=h*.5/Math.tan(camera.fov*PI/360);
    camera.far=camera.position.z*3;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  function compose(ship) {
    scene.updateMatrixWorld();
    display.render(scene,camera);
    for (let i=0;i<4;i++) {
      const sign=i%2 ? 1:-1;
      const v=anchors[i];
      if(i<2) v.set(sign*15,-31.2,0).applyMatrix4(ship.matrixWorld);
      else v.set(sign*28.4,-16,1.5).applyMatrix4(ship.wings[i-2].matrixWorld);
      v.project(camera);
      v.x=(1+v.x)*w/2; v.y=(1-v.y)*h/2;
    }
    return {anchors,scale,throttle};
  }

  function dock(time,px,py) {
    pilot.visible=assets.boss.visible=false;
    for(const m of pool) m.visible=false;
    for(const obj of flybys) if(obj) obj.visible=false;
    hero.visible=true;
    scale=Math.min(w*.00845,h*.0085);
    hero.scale.set(scale,scale*1.24,scale);
    hero.position.set(w*(.03+px*.02),h*(.018*sin(time*.9)+.061)+py*h*.018,0);
    hero.rotation.set(-.54+.07*sin(time*.47)+py*.14,-.32+.13*cos(time*.48)+px*.16,-1.02+.048*cos(time*.6),'ZXY');
    hero.wings.forEach((fin,i)=>fin.rotation.y=(i?1:-1)*(.11+.08*sin(time*1.3)));
    blue.position.set(-w*.24,-h*.18,14*scale);
    blue.distance=40*scale;
    blue.intensity=scale*66;
    flash.intensity=0;
    throttle=.84;
    return compose(hero);
  }

  function scenery(s) {
    flybys.forEach((obj,i)=>{
      if(!obj) return;
      const travel=s.wave/720;
      const pass=Math.floor(travel);
      const f=travel-pass;
      const side=(pass+i)%2 ? -1:1;
      obj.visible=s.station===i && !s.interlude && (i!==4 || s.wave<840);
      if(!obj.visible) return;
      const z=-720+530*f;
      const perspective=1-z/camera.position.z;
      const x=side*(106+95*f)+(180-s.x)*.07;
      const y=423-875*f+(s.y-576)*.1;
      obj.position.set(x*perspective,y*perspective,z);
      obj.rotation.set(.4+f*3.8,.52*sin(f*6),f*(i===0?1.35:5)*side);
      obj.scale.setScalar((i===2||i===6?3.7:1.4)*(.67+f));
    });
  }

  function flight(s,effects,dt,reduced) {
    hero.visible=false;
    pilot.visible=s.lives>0;
    scenery(s);
    const t=s.tick/60;
    if (!s.tick || s.interlude || s.shield===120) {
      bank=0; throttle=0; previousX=s.x; previousY=s.y;
    }
    if (previousTick!==s.tick) {
      const steps=Math.max(1,s.tick-previousTick);
      const dx=(s.x-previousX)/steps,dy=(s.y-previousY)/steps;
      const ease=1-Math.exp(-Math.max(steps/60,dt)*14);
      bank+=(Math.max(-1,Math.min(1,dx/4))-bank)*ease;
      throttle+=(Math.min(1,Math.hypot(dx,dy)*.3)-throttle)*ease;
      previousX=s.x; previousY=s.y; previousTick=s.tick;
    }
    scale=.35;
    pilot.scale.setScalar(scale);
    const jump=reduced?0:Math.sin(s.interlude*PI/(s.circuit>1&&s.station===0?240:120))**2;
    pilot.position.set(s.x-180,320-s.y+95*jump,-215*jump);
    pilot.rotation.set(-.35-.75*jump,-bank*.66,-bank*.135,'ZXY');
    pilot.wings.forEach((wing,i)=>{
      wing.rotation.y=(i?1:-1)*(.15+.32*throttle);
      pilot.scars[i].visible=s.lives<=i+1;
    });
    let used=0;
    for(const e of s.threats) {
      if (e.delay || !['rock','scout','flanker'].includes(e.kind)) continue;
      const rock=e.kind==='rock';
      if (rock && !variants.has(e)) variants.set(e,Math.floor(Math.abs(e.x)/17)%3);
      const model=rock ? assets.rocks[variants.get(e)] :
        e.role==='interceptor' ? assets.armor[e.hp-1] : assets[e.role??e.kind];
      let mesh=pool[used++];
      if(!mesh) { mesh=model.clone(); scene.add(mesh); pool.push(mesh); }
      mesh.visible=true;
      mesh.geometry=model.geometry;
      mesh.position.set(e.x-180,320-e.y,0);
      const entry=Math.min(1,.69+e.age/56);
      mesh.scale.setScalar(rock ? e.radius/14 : entry);
      if(rock) mesh.rotation.set(e.age*.019,e.age*.013,e.vx*e.age*.018);
      else if(e.kind==='flanker') mesh.rotation.set(.3,.55*sin(t*4),Math.sign(e.vx)*1.2,'ZXY');
      else {
        const banking=e.role==='drifter'||e.role==='diver';
        mesh.rotation.set(.22+.08*sin(t*5),banking?e.vx*.35:.41*sin(e.age*.065),
          banking?Math.atan2(e.vx,e.vy)*.72:.13*cos(e.age*.07));
      }
    }
    for(let i=used;i<pool.length;i++) pool[i].visible=false;
    const boss=assets.boss;
    boss.visible=Boolean(s.boss) || (s.station===4 && s.wave>840);
    if (boss.visible) {
      const approach=Math.min(1,(s.wave-840)/360);
      boss.position.set((s.boss?.x??180)-180,215+130*(1-approach),-480*(1-approach));
      boss.scale.setScalar(.32+.68*approach);
      boss.rotation.x=-.14+.08*cos(t);
      const phase=s.boss?.phase??1;
      boss.rotor.rotation.z=t*(.34+.2*phase);
      boss.rotor.visible=phase<3;
      boss.arms.forEach((arm,i)=>{
        arm.rotation.z=(i?1:-1)*(.34*cos(t*PI+(phase>=2?i*PI:0))-.08);
        arm.rotation.x=phase===3 ? .33*sin(t*6+i):0;
      });
    }
    let source;
    for (let i=effects.length-1;i>=0;i--) {
      const p=effects[i];
      if (p.kind==='burst'||p.kind==='engine'||p.kind==='rupture'||p.kind==='hit'||p.kind==='rock-hit') {
        source=p;
        break;
      }
    }
    flash.intensity=0;
    if (source) {
      flash.position.set(source.x-180,320-source.y,26);
      flash.intensity=170*Math.max(0,1-(s.tick-source.tick)/17);
    }
    const hole=s.threats.find(e=>e.kind==='well'&&!e.delay);
    blue.position.set((hole?.x??s.x)-180,320-(hole?.y??s.y),22);
    blue.distance=hole?145:48;
    blue.intensity=hole?255:s.cooldown*5;
    return compose(pilot);
  }
  return {size,dock,flight};
}
