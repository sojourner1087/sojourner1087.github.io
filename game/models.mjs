import * as T from './vendor/three.module.min.js';

// Bake the small panels into each moving part. One draw call per assembly,
// independent of the number of rivets, louvers and ceramic plates.
const material = new T.MeshPhongMaterial({
  vertexColors: true, side: T.DoubleSide, flatShading: true, shininess: 32, specular: 0x454a59
});
const enamel = 0xe4e6dc, white = 0xfff4da, orange = 0xff5719, amber = 0xffae36;
const ink = 0x11182a, alloy = 0x516079, steel = 0x8596aa, ion = 0x64edff;
const tau = 2 * Math.PI;
const tint = new T.Color();

class Assembly {
  positions = [];
  colors = [];
  tri(a, b, c, paint) {
    this.positions.push(...a, ...b, ...c);
    tint.set(paint);
    for (let i = 0; i < 3; i++) this.colors.push(tint.r, tint.g, tint.b);
  }
  quad(a, b, c, d, color) {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }
  // Sections run from tail to nose. Coordinates are y, half-width, bottom,
  // shoulder and ridge height. Angled chines catch the two rim lights.
  hull(x, rows, color, side = color) {
    let last;
    for (const [y, w, base, edge, ridge] of rows) {
      const row = [[x-w,y,base],[x-w,y,edge],[x-.58*w,y,ridge],[x+.58*w,y,ridge],[x+w,y,edge],[x+w,y,base]];
      if (last) {
        for (let j = 0; j < 6; j++) {
          const k = (j+1)%6;
          this.quad(last[j],last[k],row[k],row[j], j===2 ? color : side);
        }
      } else this.cap(row,side);
      last = row;
    }
    this.cap(last,color);
  }
  cap(points, color) {
    for (let j = 2; j < points.length; j++) this.tri(points[0],points[j-1],points[j],color);
  }
  plate(points, z, depth, color, edge = alloy) {
    const a = points.map(([x,y])=>[x,y,z]);
    const b = points.map(([x,y])=>[x,y,z-depth]);
    this.cap(a,color);
    this.cap(b,edge);
    for (let i=0; i<a.length; i++) {
      const j=(i+1)%a.length;
      this.quad(a[i],a[j],b[j],b[i],edge);
    }
  }
  panel(x,y,z,w,h,c) {
    this.quad([x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z],c);
  }
  // Lathe around local +Y for turbines or +Z for collars and bearings.
  ring(x,y,z,a,b,length,c,vertical=false,n=12) {
    const point = (i,r,l) => {
      const u = Math.cos(i*tau/n)*r, v = Math.sin(i*tau/n)*r;
      return vertical ? [x+u,y+v,z+l] : [x+u,y+l,z+v];
    };
    for (let i=0;i<n;i++) this.quad(point(i,a,0),point(i+1,a,0),point(i+1,b,length),point(i,b,length),c);
  }
  build() {
    const g = new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
    g.computeVertexNormals();
    return new T.Mesh(g,material);
  }
}

function wing(side, detail) {
  const a = new Assembly();
  const plate = (p,z,d,c,e) => a.plate(p.map(([x,y])=>[side*x,y]),z,d,c,e);
  plate([[0,17],[31,-15],[28,-24],[0,-17]],-.4,3,ink);
  plate([[0,16],[30,-14.5],[28,-21],[0,-14]],.2,1.8,enamel,steel);
  plate([[16,-1.1],[21,-6.3],[19,-18.6],[13,-17.1]],.4,.22,orange);
  plate([[23,-8.4],[29,-14.7],[27.6,-20],[21,-18.8]],.55,.3,alloy,ink);
  plate([[27,-11],[30,-9],[30,-21],[27,-24]],1.3,2.6,orange);
  if (detail) {
    plate([[2,11],[11,1.5],[9,-14],[2,-12]],.54,.22,white);
    plate([[12,2],[12.35,1.7],[10,-16],[9.7,-16]],.6,.12,alloy);
    plate([[4,-9],[26,-15.5],[26,-16],[4,-9.6]],.71,.1,ink);
    for (let i=0;i<4;i++) a.panel(side*6,-6+i*1.5,.9,5,.9,alloy);
    a.panel(side*28.4,-16,1.5,1.5,3,white);
    a.panel(side*26,-14,.65,.6,3,ink);
    for(let i=0;i<4;i++) a.panel(side*(16+i*.86),-11,.78,.38,2.8,white);
    for(let i=0;i<3;i++) a.panel(side*(20+i*.95),-9+i*.13,.79,.44,.65,ink);
  }
  return a.build();
}

function nacelle(a,x,detail) {
  a.hull(x,[[-29,6,-6,3,6],[-15,8,-7,5,9],[11,6,-4,4,6],[19,2,-1,0,2]],ink,alloy);
  a.hull(x,[[-23,7,-3,4,8],[-12,8,-3,6,10],[7,7,-2,5,8],[18,3,-1,2,4]],enamel,steel);
  a.hull(x,[[-12,8.3,-3.2,6.3,10.3],[-4,8,-3,6,9.5]],orange,orange);
  a.hull(x,[[9,6.6,0,4.8,7.5],[17.8,3.2,0,2.1,4.3]],orange,orange);
  a.ring(x,-31,0,6.3,7,7,alloy);
  a.ring(x,-31,0,6.35,4.7,0,ink);
  a.ring(x,-31.1,0,4.8,0,0,ion);
  if (!detail) return;
  for (let i=0;i<3;i++) a.ring(x,-30+i*2,0,6.7+i*.23,6.8+i*.23,.85,i===1?ion:ink);
  for (let i=0;i<6;i++) a.panel(x,-20+i*1.05,8.8+i*.19,5.5,.68,ink);
  for (const s of [-1,1]) {
    a.panel(x+s*3,-6,9.94,.4,3,white);
    a.panel(x+s*2.4,2,9.05,.65,4,alloy);
  }
  a.panel(x,-1,9.35,6,.55,ink);
  // Inset maintenance hatch and fastening pins.
  for(const s of [-1,1]) {
    a.quad([x+2.7*s,6,8.2],[x+3*s,6,8.2],[x+3*s,1,8.85],[x+2.7*s,1,8.85],alloy);
    for(const y of [1,5]) a.panel(x+s*2,y,9.36-y*.13,.42,.42,ink);
  }
  a.panel(x,-1.7,9.5,6,.6,amber);
  // Dorsal stabilizer.
  const s = Math.sign(x);
  a.quad([x+s*3,-24,5],[x+s*8,-29,17],[x+s*8,-24,17],[x+s*3,-9,6],ink);
  a.quad([x+s*8,-29,17],[x+s*8.5,-29,18.4],[x+s*8.5,-25,18.4],[x+s*8,-24,17],orange);
}

function fuselage(detail) {
  const a = new Assembly();
  a.hull(0,[[-24,7,-4,1,5],[-8,13,-7,5,10],[10,11,-6,3,9],[41,2,-1,0,1]],ink,alloy);
  a.hull(0,[[-20,7,3,6,7],[-6,11.5,3,8,10],[9,11,2,7,9],[30,5,0,3,5],[42,1.6,-.5,1,1.5]],enamel,steel);
  a.hull(0,[[26,6.5,0,4,6.1],[32,4.7,0,2.9,4.7]],orange,orange);
  a.hull(0,[[-6,7,7,9,11],[5,8,7,11,13],[22,4,4,6,7]],ink,alloy);
  a.hull(0,[[-4,5.8,9,11,12],[4,7,9,14,16],[12,5.4,8,11,14],[21,2,6,7,8]],0x09203c,0x135270);
  for (const side of [-1,1]) {
    nacelle(a,side*15,detail);
    a.hull(side*9,[[0,2,3,6,10],[15,2.4,2,5,7],[28,1,0,2,3]],white,orange);
  }
  if (detail) {
    a.quad([-3.8,4,16.05],[3.8,4,16.05],[3,12,14.08],[-3,12,14.08],0x0e344a);
    a.quad([-3.1,11.7,14.18],[3.1,11.7,14.18],[3,12,14.09],[-3,12,14.09],0x5cacc9);
    a.quad([-3.9,4,16.1],[-3.12,4,16.1],[-2,12,14.1],[-3.1,12,14.1],ion);
    a.quad([-4,4,16.15],[4,4,16.15],[3.95,5,15.95],[-3.95,5,15.95],alloy);
    a.quad([2,12,14.1],[3.1,12,14.1],[1.15,21,8.1],[.9,21,8.1],white);
    a.quad([-1,32,4.8],[1,32,4.8],[.6,41,2],[-.6,41,2],orange);
    for (const s of [-1,1]) {
      for (let i=0;i<5;i++) a.panel(s*8.9,6+i,9.05-i*.2,1,.44,ink);
      a.panel(s*6,-12,9.1,.45,4,ink);
    }
    // Postal seal on a sloped hatch.
    const p = (x,y,h=0)=>[x,y,10.55+(y+6)*.207+h];
    a.quad(p(-5,-16),p(5,-16),p(5,-9),p(-5,-9),orange);
    for (const s of [-1,1]) a.quad(p(0,-14,.1),p(s*5,-10,.1),p(s*5,-9,.1),p(0,-12.6,.1),white);
    for (let i=0;i<5;i++) a.panel(0,-17.4-i,8-i*.18,8,.5,ink);
    // Fine chips along the ceramic leading edges, deterministic at load time.
    for (let i=0;i<48;i++) {
      const x=(i%2?1:-1)*(12+(i*19%31)/5);
      const y=(i*23%41)/4-22;
      a.panel(x,y,8.33+(y+23)*.18,.15+(i%3)*.14,.27+(i%4)*.18,i%4?steel:white);
    }
  }
  return a.build();
}

function damage(side) {
  const a = new Assembly();
  a.hull(side*15,[[-22,4,8,8.1,8.4],[-14,5.2,9,9.9,10],[-5,1.6,9,9.5,10.2]],ink,alloy);
  for (let i=0;i<3;i++) a.panel(side*(13+i*2),-15+i,10.6,.8,4,orange);
  return a.build();
}

export function skiff(detail=false) {
  const ship = new T.Group();
  ship.add(fuselage(detail));
  ship.wings = [];
  ship.scars = [];
  for (const s of [-1,1]) {
    const fin = wing(s,detail), scar = damage(s);
    fin.position.x=s*15;
    ship.add(fin,scar);
    ship.wings.push(fin);
    ship.scars.push(scar);
    scar.visible=false;
  }
  return ship;
}

function drone(role, armor=0) {
  const flanker=role==='flanker';
  const a = new Assembly();
  const trim = ({flanker:0xff6b20, drifter:0xef4197, hunter:0xff2a17, diver:0x9352ff,
    escort:0x93a9c2, carrier:0xffbd29, interceptor:0xf44220})[role] ?? 0xd62243;
  a.hull(0,[[-9,1,-2,1,3],[-3,5,-4,4,6],[5,4,-1,1,4],[8,2,-1,0,2]],ink,trim);
  for (const s of [-1,1]) {
    const plate = (p,z,c) => a.plate(p.map(([x,y])=>[s*x,y]),z,2,c,trim);
    if(role==='diver') {
      plate([[1,-13],[8,6],[4,12],[1,6]],2,trim);
      plate([[4,2],[6,6],[4,11],[3,8]],3,white);
    } else if(role==='hunter') {
      plate([[2,4],[7,7],[11,-3],[7,-11],[6,-1]],1,trim);
      plate([[7,6],[10,-3],[9,-6],[6,1]],3,white);
    } else if(role==='drifter') {
      plate([[1,1],[13,6],[8,-2],[2,-4]],2,trim);
      plate([[4,3],[12,6],[10,4]],3,white);
    } else if(role==='interceptor') {
      plate([[1,10],[12,5],[10,-7],[2,-12]],1,trim);
      plate([[5,9],[14,4],[15,-4],[8,-10]],2,ink);
      if(armor>=2) plate([[7,7],[13,3],[11,-5],[5,-8]],5,steel);
      if(armor>=3) plate([[2,10],[9,6],[5,-4],[2,-5]],6,white);
      if(armor===4) plate([[5,-7],[13,-4],[10,-11],[2,-12]],7,orange);
    } else if(role==='carrier'||role==='escort') {
      plate([[2,7],[9,5],[9,-6],[3,-9]],2,role==='carrier'?amber:steel);
      plate([[3,3],[10,1],[9,-2],[3,-1]],3,ink);
    } else if(flanker) {
      plate([[1,-7],[13,8],[6,6],[3,2]],2,trim);
      plate([[3,-1],[11,8],[6,13],[5,4]],3,steel);
      plate([[3,-4],[9,2],[10,6],[3,0]],3.4,white);
    } else {
      plate([[2,4],[9,10],[11,5],[6,-3]],1,trim);
      plate([[4,0],[8,-2],[9,-10],[5,-5]],2,steel);
      plate([[5,4],[8,8],[8,5],[5,0]],2,white);
    }
  }
  a.ring(0,-2,6,3.6,2.6,1,trim,true);
  a.ring(0,-2,7,2.6,0,1,0xffdbb5,true);
  return a.build();
}

function rock(seed) {
  const a = new Assembly(), g = new T.IcosahedronGeometry(14,2);
  const p = g.attributes.position;
  const point = new T.Vector3();
  const crater = new T.Vector3(.4,.3,1).normalize();
  for(let i=0;i<p.count;i+=3) {
    const triangle=[];
    for(let k=0;k<3;k++) {
      point.fromBufferAttribute(p,i+k);
      const bump = Math.sin(seed+point.x*.8+Math.cos(point.z)*point.y)*.12;
      const d = point.clone().normalize().distanceTo(crater);
      point.multiplyScalar(.95+bump+(d<.31 ? -.22 : d<.5 ? .12 : 0));
      triangle.push(point.toArray());
    }
    const vein = Math.abs(triangle[0][1]+triangle[0][2]*.4)<1.4;
    a.tri(...triangle,vein?0xf7a34e:[0x967766,0xb79b82,0x655660,0x85736f][(i+seed)%4]);
  }
  g.dispose();
  return a.build();
}

function relay(wreck) {
  const a=new Assembly();
  a.hull(0,[[-23,3,-5,3,5],[-16,10,-6,4,10],[16,10,-6,4,10],[23,3,-5,3,5]],alloy,steel);
  a.ring(0,-5,0,12,12,10,orange);
  a.ring(0,18,0,11,3,9,enamel);
  a.ring(0,26,0,2,1,19,white);
  for (const side of [-1,1]) {
    if(wreck && side===1) continue;
    const x=side*42;
    a.plate([[0,-2],[x,-2],[x,2],[0,2]],1,3,steel);
    for(const y of [-9,9]) {
      a.plate([[x-23,y-8],[x+23,y-8],[x+23,y+8],[x-23,y+8]],3,2,0x345580);
      for(let i=-22;i<=22;i+=5.5) a.panel(x+i,y,3.1,.5,16,steel);
      for(let j=-8;j<=8;j+=4) a.panel(x,y+j,3.2,46,.5,enamel);
    }
  }
  return a.build();
}

function cargoPod() {
  const a=new Assembly();
  a.hull(0,[[-22,12,-10,7,10],[22,12,-10,7,10]],0x994622,0x64382b);
  for (let i=-18;i<20;i+=4) a.panel(0,i,10.2,12,1,steel);
  for (const y of [-21,14]) a.hull(0,[[y,13,-12,8,12],[y+6,13,-12,8,12]],alloy,ink);
  return a.build();
}

function sortingEngine() {
  const root = new T.Group(), hub = new Assembly(), ring = new Assembly();
  hub.ring(0,0,-7,47,41,10,ink,true,24);
  hub.ring(0,0,3,41,26,4,alloy,true,24);
  hub.ring(0,0,7,26,22,3,amber,true,24);
  hub.ring(0,0,10,22,17,1,ink,true,24);
  hub.ring(0,0,11,17,0,3,ink,true,24);
  for(const s of [-1,1]) hub.ring(0,0,14,6+s,5+s,0,orange,true,20);
  for(let i=0;i<12;i++) {
    const p = (r,f)=>[r*Math.cos(tau*(i+f)/12),r*Math.sin(tau*(i+f)/12)];
    ring.plate([p(27,0),p(43,.07),p(43,.87),p(27,.92)],10,6,i%3?steel:orange,ink);
    ring.plate([p(31,.1),p(40,.16),p(40,.3),p(31,.24)],10.2,.15,ink);
  }
  root.rotor = ring.build();
  root.add(hub.build(),root.rotor);
  root.arms=[];
  for(const s of [-1,1]) {
    const arm = new Assembly();
    const plate = (p,z,c) => arm.plate(p.map(([x,y])=>[s*x,y]),z,6,c,ink);
    plate([[-9,15],[27,22],[37,12],[14,-10],[-8,-11]],-2,alloy);
    plate([[10,13],[32,16],[37,10],[17,1]],0,orange);
    plate([[22,9],[38,10],[32,-21],[24,-27]],1,steel);
    plate([[22,-11],[34,-10],[25,-38],[18,-39]],2,ink);
    plate([[25,-15],[31,-15],[23,-35],[21,-36]],3,orange);
    arm.ring(0,0,2,13,9,5,steel,true);
    arm.ring(0,0,7,9,0,0,ink,true);
    arm.ring(0,0,8,6,4,0,orange,true);
    const part=arm.build();
    part.position.set(s*48,4,0);
    root.arms.push(part);
    root.add(part);
  }
  return root;
}

export function fleet() {
  return {
    ...Object.fromEntries(['scout','hunter','drifter','diver','carrier','escort','flanker'].map(role=>[role,drone(role)])),
    armor:[1,2,3,4].map(hp=>drone('interceptor',hp)),
    rocks:[rock(1),rock(2),rock(3)], boss:sortingEngine(),
    satellite:relay(false), wreck:relay(true), cargo:cargoPod()
  };
}
