import {
  BoxGeometry,
  CanvasTexture,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  SRGBColorSpace,
  TorusGeometry,
} from 'three';

// Three authored cards, shared materials, and a small common base. No external assets.
export function createWorkspace() {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  const geometry = value => {
    geometries.add(value);
    return value;
  };
  const material = value => {
    materials.add(value);
    return value;
  };
  const ceramic = material(
    new MeshPhysicalMaterial({ color: '#e4edf6', roughness: 0.35, metalness: 0.12, clearcoat: 0.4 })
  );
  const blue = material(
    new MeshStandardMaterial({ color: '#1565c0', roughness: 0.38, metalness: 0.25 })
  );
  const edge = material(
    new MeshStandardMaterial({ color: '#aec7e1', roughness: 0.4, metalness: 0.25 })
  );
  const joined = material(
    new MeshStandardMaterial({
      color: '#1565c0',
      transparent: true,
      opacity: 0,
      roughness: 0.5,
      depthWrite: false,
    })
  );
  const rounded = (width, height, depth, radius = 0.12) => {
    const shape = new Shape();
    const x = -width / 2;
    const y = -height / 2;
    const r = radius;
    shape.moveTo(x + r, y);
    shape.lineTo(x + width - r, y);
    shape.quadraticCurveTo(x + width, y, x + width, y + r);
    shape.lineTo(x + width, y + height - r);
    shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    shape.lineTo(x + r, y + height);
    shape.quadraticCurveTo(x, y + height, x, y + height - r);
    shape.lineTo(x, y + r);
    shape.quadraticCurveTo(x, y, x + r, y);
    const result = geometry(
      new ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.025,
        bevelSegments: 2,
        steps: 1,
        curveSegments: 6,
      })
    );
    result.translate(0, 0, -depth / 2);
    return result;
  };
  const add = (parent, geo, surface, x = 0, y = 0, z = 0) => {
    const mesh = new Mesh(geo, surface);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const screen = id => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    const inverted = id === 'Tasks';
    ctx.fillStyle = inverted ? '#1565c0' : '#f9fbff';
    ctx.fillRect(0, 0, 600, 720);
    ctx.fillStyle = inverted ? '#edf3fb' : '#172b47';
    ctx.font = '500 46px sans-serif';
    ctx.fillText(id, 48, 92);
    ctx.strokeStyle = inverted ? '#85bdff' : '#dce9f8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(48, 130);
    ctx.lineTo(552, 130);
    ctx.stroke();
    const row = (y, width) => {
      ctx.fillStyle = inverted ? '#85bdff' : '#dce9f8';
      ctx.fillRect(104, y, width, 16);
      ctx.strokeStyle = inverted ? '#edf3fb' : '#1565c0';
      ctx.lineWidth = 5;
      ctx.strokeRect(48, y - 8, 30, 30);
    };
    if (id === 'Attendance') {
      ctx.strokeStyle = '#1565c0';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(300, 290, 90, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(260, 289);
      ctx.lineTo(290, 319);
      ctx.lineTo(344, 260);
      ctx.stroke();
      ctx.fillStyle = '#586b84';
      ctx.font = '32px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('The day, in view.', 300, 450);
      ctx.textAlign = 'left';
      row(530, 310);
      row(600, 230);
    } else if (id === 'Tasks') {
      row(222, 310);
      row(340, 250);
      row(458, 300);
      ctx.fillStyle = '#edf3fb';
      ctx.font = '32px sans-serif';
      ctx.fillText('Work in progress.', 48, 630);
    } else {
      ctx.fillStyle = '#1565c0';
      ctx.fillRect(48, 195, 504, 85);
      ctx.fillStyle = '#dce9f8';
      for (let n = 0; n < 4; n++) {
        ctx.fillRect(48, 345 + n * 65, 210, 12);
        ctx.fillRect(410, 345 + n * 65, 142, 12);
      }
      ctx.fillStyle = '#586b84';
      ctx.font = '32px sans-serif';
      ctx.fillText('Every component.', 48, 665);
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    textures.add(texture);
    return material(new MeshBasicMaterial({ map: texture, toneMapped: false }));
  };
  const world = new Group();
  world.name = 'minimal-workday';
  const specifications = [
    ['Attendance', 1.45, 1.95],
    ['Tasks', 1.65, 1.85],
    ['Payroll', 1.45, 1.8],
  ];
  const payrollLayers = [];
  const cards = specifications.map(([label, width, height], index) => {
    const root = new Group();
    root.name = label.toLowerCase();
    world.add(root);
    if (index === 2) {
      const back = add(root, rounded(width, height, 0.08), edge, 0.08, -0.06, -0.12);
      back.rotation.z = -0.05;
      payrollLayers.push(back);
      const sheet = add(root, rounded(width, height, 0.05), ceramic, 0.14, -0.1, -0.2);
      sheet.rotation.z = -0.08;
      payrollLayers.push(sheet);
    }
    if (index === 0) add(root, rounded(width + 0.06, height + 0.06, 0.04), edge, 0, 0, -0.09);
    add(root, rounded(width, height, 0.12), index === 1 ? blue : ceramic);
    const face = add(
      root,
      geometry(new PlaneGeometry(width - 0.1, height - 0.1)),
      screen(label),
      0,
      0,
      0.092
    );
    face.name = 'illustrative-face';
    if (index === 1) {
      const rail = geometry(new BoxGeometry(0.72, 0.035, 0.035));
      add(root, rail, edge, -0.12, -0.37, 0.13);
      add(root, rail, edge, -0.12, -0.05, 0.13);
    }
    return root;
  });
  const base = add(world, rounded(5.3, 1.1, 0.09), joined, 0, -1.22, -0.1);
  base.rotation.x = -Math.PI / 2;
  const lineGeo = geometry(new BoxGeometry(1.6, 0.025, 0.025));
  const lines = [
    add(world, lineGeo, joined, -0.8, -0.91, -0.17),
    add(world, lineGeo, joined, 0.8, -0.91, -0.17),
  ];
  // These details stay attached to the same three objects throughout the story.
  const attendanceSignal = new Group();
  cards[0].add(attendanceSignal);
  const ring = add(
    attendanceSignal,
    geometry(new TorusGeometry(0.25, 0.035, 8, 40)),
    blue,
    0.58,
    -0.62,
    0.3
  );
  const tickGeo = geometry(new BoxGeometry(0.035, 0.16, 0.035));
  const tickLeft = add(attendanceSignal, tickGeo, blue, 0.51, -0.63, 0.31);
  tickLeft.rotation.z = 0.65;
  const tickRight = add(
    attendanceSignal,
    geometry(new BoxGeometry(0.035, 0.25, 0.035)),
    blue,
    0.62,
    -0.6,
    0.31
  );
  tickRight.rotation.z = -0.65;
  ring.name = 'check-in-signal';
  const taskFlow = new Group();
  cards[1].add(taskFlow);
  const laneGeo = rounded(0.42, 0.38, 0.06, 0.05);
  [-0.5, 0, 0.5].forEach(x => add(taskFlow, laneGeo, ceramic, x, -1.12, 0.15));
  const taskToken = add(taskFlow, rounded(0.24, 0.2, 0.09, 0.04), blue, -0.5, -1.12, 0.24);
  return {
    world,
    cards,
    base,
    lines,
    joined,
    attendanceSignal,
    taskFlow,
    taskToken,
    payrollLayers,
    dispose() {
      geometries.forEach(value => value.dispose());
      materials.forEach(value => value.dispose());
      textures.forEach(value => value.dispose());
    },
  };
}
