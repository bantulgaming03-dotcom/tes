/* Nexora hologram - three.js r149. Kepala dibangun dari irisan kontur (slice) bertopografi wajah. */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function sstep(e0, e1, x) { var t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
  function mix(a, b, t) { return a + (b - a) * t; }

  // ---------- bentuk kepala ----------
  var PROF = { a: 0, c: 0 };
  function prof(y) {
    var a = 0, c = 0;
    if (y <= 1.30 && y >= -1.28) {
      var yn = y >= 0 ? y / 1.30 : y / 1.28;
      var e = Math.sqrt(Math.max(0, 1 - yn * yn));
      var aw = 0.82, cd = 0.98;
      if (y < 0) { var k = Math.min(1, -y / 1.28); aw *= 1 - 0.40 * Math.pow(k, 1.5); cd *= 1 - 0.22 * k; }
      a = aw * e; c = cd * e;
    }
    if (y < -0.80) {
      var n = 0.34 + 0.95 * sstep(-1.45, -2.0, y);
      if (n > a) a = n;
      if (n * 0.58 > c) c = n * 0.58;
    }
    PROF.a = a; PROF.c = c;
    return PROF;
  }

  function features(x, y) {
    var ax = Math.abs(x), x2 = x * x, z = 0, d;
    z += 0.17 * Math.exp(-x2 / 0.012) * sstep(0.34, -0.12, y) * (1 - sstep(-0.34, -0.26, y));
    z += 0.15 * Math.exp(-(x2 + (y + 0.33) * (y + 0.33) * 1.8) / 0.019);
    d = ax - 0.15; z += 0.06 * Math.exp(-(d * d + (y + 0.30) * (y + 0.30)) / 0.006);
    d = ax - 0.34; z -= 0.085 * Math.exp(-(d * d / 0.020 + (y - 0.22) * (y - 0.22) / 0.010));
    z += 0.075 * Math.exp(-(y - 0.40) * (y - 0.40) / 0.0055) * Math.exp(-x2 / 0.55);
    d = ax - 0.52; z += 0.055 * Math.exp(-(d * d / 0.022 + (y + 0.10) * (y + 0.10) / 0.026));
    d = ax - 0.43; z -= 0.04 * Math.exp(-(d * d / 0.03 + (y + 0.50) * (y + 0.50) / 0.03));
    z += 0.075 * Math.exp(-(x2 / 0.055 + (y + 0.60) * (y + 0.60) / 0.0032));
    z += 0.08 * Math.exp(-(x2 / 0.06 + (y + 0.77) * (y + 0.77) / 0.0045));
    z -= 0.055 * Math.exp(-(x2 / 0.08 + (y + 0.675) * (y + 0.675) / 0.00045));
    z += 0.10 * Math.exp(-(x2 / 0.05 + (y + 1.02) * (y + 1.02) / 0.022));
    z -= 0.035 * Math.exp(-(x2 / 0.05 + (y + 0.90) * (y + 0.90) / 0.003));
    return z;
  }

  function frontZ(x, y) {
    var p = prof(y), a = p.a, c = p.c;
    if (a < 0.02) return 0;
    var r = clamp(x / a, -0.999, 0.999);
    var cz = Math.sqrt(1 - r * r);
    var xx = r * a;
    return c * cz + sstep(0, 0.55, cz) * features(xx, y);
  }

  function glowTexture(size, hard) {
    var d = new Uint8Array(size * size * 4), h = size / 2;
    for (var j = 0; j < size; j++) for (var i = 0; i < size; i++) {
      var dx = (i + 0.5 - h) / h, dy = (j + 0.5 - h) / h;
      var r = Math.sqrt(dx * dx + dy * dy);
      var v = clamp(1 - r, 0, 1);
      v = Math.pow(v, hard);
      var k = (j * size + i) * 4;
      d[k] = 255; d[k + 1] = 255; d[k + 2] = 255; d[k + 3] = Math.round(v * 255);
    }
    var t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
    t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }

  var ADD = THREE.AdditiveBlending;
  function lineMat(extra) {
    var o = { transparent: true, blending: ADD, depthWrite: false };
    for (var k in extra) o[k] = extra[k];
    return new THREE.LineBasicMaterial(o);
  }
  function circlePts(r, n) {
    var a = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) { var t = i / n * TAU; a[i * 3] = Math.cos(t) * r; a[i * 3 + 1] = 0; a[i * 3 + 2] = Math.sin(t) * r; }
    return a;
  }
  function circleLine(r, n, mat) {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(circlePts(r, n), 3));
    return new THREE.LineLoop(g, mat);
  }

  var COLORS = {
    idle: [0.43, 0.96, 1.0],
    thinking: [0.52, 0.78, 1.0],
    speaking: [0.72, 1.0, 1.0],
    gift: [1.0, 0.78, 0.35],
    error: [1.0, 0.42, 0.5]
  };

  var H = {
    state: 'idle', level: 0, mouth: 0,
    _inited: false
  };

  H.init = function (quality) {
    if (H._inited) return; H._inited = true;
    var Q = { 1: [48, 64, 1.5], 2: [64, 88, 1.8], 3: [84, 112, 2.0] }[quality] || [64, 88, 1.8];
    var R = Q[0], C = Q[1], dprMax = Q[2];

    var canvas = document.getElementById('holo');
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    var dpr = Math.min(window.devicePixelRatio || 1, dprMax);
    renderer.setPixelRatio(dpr);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
    camera.position.set(0, 0, 7.2);

    var root = new THREE.Group(); scene.add(root);
    var head = new THREE.Group(); root.add(head);

    var glow = glowTexture(64, 1.6), dot = glowTexture(32, 0.9);
    var color = new THREE.Color(COLORS.idle[0], COLORS.idle[1], COLORS.idle[2]);
    var target = new THREE.Color();

    // ----- geometri kepala -----
    var N = R * C;
    var yTop = 1.30, yBot = -2.0;
    var pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    var bx = new Float32Array(N), by = new Float32Array(N), bz = new Float32Array(N);
    var rowY = new Float32Array(R), rowFade = new Float32Array(R), jawW = new Float32Array(R), colF = new Float32Array(C);
    var jawRows = [];
    for (var r = 0; r < R; r++) {
      var y0 = yTop + (yBot - yTop) * r / (R - 1);
      rowY[r] = y0;
      rowFade[r] = mix(0.04, 1, sstep(-2.0, -1.4, y0));
      jawW[r] = sstep(-0.62, -0.92, y0) * (1 - sstep(-1.15, -1.6, y0));
      if (jawW[r] > 0.001) jawRows.push(r);
      var p = prof(y0), a = p.a, c = p.c;
      for (var k = 0; k < C; k++) {
        var th = k / C * TAU, sx = Math.sin(th), cz = Math.cos(th);
        var x = a * sx, z = c * cz;
        if (cz > 0 && a > 0.02) z += sstep(0, 0.55, cz) * features(x, y0);
        var i = r * C + k;
        bx[i] = x; by[i] = y0; bz[i] = z;
        pos[i * 3] = x; pos[i * 3 + 1] = y0; pos[i * 3 + 2] = z;
        if (r === 0) colF[k] = 0.42 + 0.58 * sstep(-0.35, 0.85, cz);
      }
    }
    var geo = new THREE.BufferGeometry();
    var posAttr = new THREE.BufferAttribute(pos, 3), colAttr = new THREE.BufferAttribute(col, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage); colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr); geo.setAttribute('color', colAttr);
    var idx = [], mer = Math.max(4, Math.round(C / 12));
    for (r = 0; r < R; r++) for (k = 0; k < C; k++) {
      idx.push(r * C + k, r * C + (k + 1) % C);
      if (r < R - 1 && k % mer === 0) idx.push(r * C + k, (r + 1) * C + k);
    }
    geo.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
    var lines = new THREE.LineSegments(geo, lineMat({ vertexColors: true, opacity: 0.95 }));
    head.add(lines);

    var pgeo = new THREE.BufferGeometry();
    pgeo.setAttribute('position', posAttr); pgeo.setAttribute('color', colAttr);
    var pidx = [];
    for (r = 0; r < R; r += 2) for (k = 0; k < C; k += 2) pidx.push(r * C + k);
    pgeo.setIndex(new THREE.BufferAttribute(new Uint16Array(pidx), 1));
    var points = new THREE.Points(pgeo, new THREE.PointsMaterial({
      size: 0.045, map: dot, vertexColors: true, transparent: true, blending: ADD, depthWrite: false, sizeAttenuation: true
    }));
    head.add(points);

    // ----- mata, alis, bibir -----
    var eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: ADD, depthWrite: false, side: THREE.DoubleSide, opacity: 0.95 });
    var eyes = new THREE.Group(), eyeL = new THREE.Group(), eyeR = new THREE.Group();
    [eyeL, eyeR].forEach(function (g, n) {
      var sgn = n === 0 ? -1 : 1;
      g.add(new THREE.Mesh(new THREE.RingGeometry(0.062, 0.08, 32), eyeMat));
      g.add(new THREE.Mesh(new THREE.CircleGeometry(0.03, 20), eyeMat));
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffffff, transparent: true, blending: ADD, depthWrite: false, opacity: 0.55 }));
      sp.scale.set(0.46, 0.46, 1); sp.position.z = -0.01; g.add(sp);
      g.userData.sgn = sgn; g.userData.glow = sp;
      eyes.add(g);
    });
    head.add(eyes);
    var EYE_X = 0.34, EYE_Y = 0.22;
    eyeL.position.set(-EYE_X, EYE_Y, frontZ(-EYE_X, EYE_Y) + 0.04);
    eyeR.position.set(EYE_X, EYE_Y, frontZ(EYE_X, EYE_Y) + 0.04);

    var browN = 9, browMat = lineMat({ color: 0xffffff, opacity: 0.85 });
    function makeLine(n, mat) {
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      var l = new THREE.Line(g, mat); l.frustumCulled = false; head.add(l); return l;
    }
    var browL = makeLine(browN, browMat), browR = makeLine(browN, browMat);
    var lipN = 25, lipMat = lineMat({ color: 0xffffff, opacity: 0.95 });
    var lipU = makeLine(lipN, lipMat), lipD = makeLine(lipN, lipMat);

    // cincin pindai mengikuti kontur kepala
    var scanMat = lineMat({ color: 0xffffff, opacity: 0.9 });
    var scanRing = circleLine(1, 120, scanMat); head.add(scanRing);

    // ----- proyektor: sinar, cincin dasar, halo -----
    var beamMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: ADD, side: THREE.DoubleSide,
      uniforms: { uColor: { value: color.clone() }, uTime: { value: 0 }, uAmp: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uColor; uniform float uTime; uniform float uAmp; varying vec2 vUv;' +
        'void main(){ float f=pow(1.0-vUv.y,1.7); float s=0.55+0.45*sin(vUv.x*120.0+uTime*1.5)*sin(vUv.x*37.0-uTime*0.7);' +
        'float a=f*s*(0.11+0.10*uAmp); gl_FragColor=vec4(uColor,a); }'
    });
    var beam = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.95, 3.9, 64, 1, true), beamMat);
    beam.position.y = -0.1; root.add(beam);

    var baseY = -2.05, baseRings = [];
    [[1.15, 0.9], [1.6, 0.6], [2.05, 0.4]].forEach(function (rr) {
      var l = circleLine(rr[0], 120, lineMat({ color: 0xffffff, opacity: rr[1] })); l.position.y = baseY; root.add(l); baseRings.push(l);
    });
    var tickPts = [];
    for (var t = 0; t < 120; t++) {
      var an = t / 120 * TAU, r0 = 1.72, r1 = t % 5 === 0 ? 1.92 : 1.82;
      tickPts.push(Math.cos(an) * r0, 0, Math.sin(an) * r0, Math.cos(an) * r1, 0, Math.sin(an) * r1);
    }
    var tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tickPts), 3));
    var ticks = new THREE.LineSegments(tg, lineMat({ color: 0xffffff, opacity: 0.7 })); ticks.position.y = baseY; root.add(ticks);
    var disc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glow, color: 0xffffff, transparent: true, blending: ADD, depthWrite: false, opacity: 0.55 }));
    disc.rotation.x = -Math.PI / 2; disc.scale.set(5.2, 5.2, 1); disc.position.y = baseY; root.add(disc);
    var halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffffff, transparent: true, blending: ADD, depthWrite: false, opacity: 0.32 }));
    halo.scale.set(6.2, 6.2, 1); halo.position.set(0, 0.2, -1.3); root.add(halo);

    // ----- cincin orbit -----
    var orbit = new THREE.Group(); root.add(orbit); orbit.position.y = 0.15;
    var ringA = circleLine(1.5, 160, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.07, gapSize: 0.05, transparent: true, blending: ADD, depthWrite: false, opacity: 0.6 }));
    ringA.computeLineDistances(); ringA.rotation.x = 0.22; orbit.add(ringA);
    var arcMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: ADD, depthWrite: false, side: THREE.DoubleSide, opacity: 0.55 });
    var ringB = new THREE.Mesh(new THREE.RingGeometry(1.78, 1.795, 120, 1, 0, 4.2), arcMat);
    ringB.rotation.set(Math.PI / 2 - 0.5, 0.2, 0); orbit.add(ringB);
    var ringC = new THREE.Mesh(new THREE.RingGeometry(1.28, 1.292, 120, 1, 0, 2.2), arcMat);
    ringC.rotation.set(Math.PI / 2 + 0.35, 0, 0.6); orbit.add(ringC);

    // ----- partikel melayang -----
    var PN = 160, ppos = new Float32Array(PN * 3), pvel = new Float32Array(PN);
    for (var q = 0; q < PN; q++) resetP(q, true);
    function resetP(i, any) {
      var an = Math.random() * TAU, rr = 0.8 + Math.random() * 1.5;
      ppos[i * 3] = Math.cos(an) * rr; ppos[i * 3 + 2] = Math.sin(an) * rr;
      ppos[i * 3 + 1] = any ? mix(-2.0, 1.8, Math.random()) : -2.0;
      pvel[i] = 0.12 + Math.random() * 0.3;
    }
    var pg = new THREE.BufferGeometry(); var pposAttr = new THREE.BufferAttribute(ppos, 3); pposAttr.setUsage(THREE.DynamicDrawUsage);
    pg.setAttribute('position', pposAttr);
    var pm = new THREE.PointsMaterial({ size: 0.06, map: dot, color: 0xffffff, transparent: true, blending: ADD, depthWrite: false, opacity: 0.75 });
    root.add(new THREE.Points(pg, pm));

    // ----- ledakan gift -----
    var BN = 140, bpos = new Float32Array(BN * 3), bcol = new Float32Array(BN * 3), bvel = new Float32Array(BN * 3), blife = new Float32Array(BN);
    var bg = new THREE.BufferGeometry(); var bposAttr = new THREE.BufferAttribute(bpos, 3), bcolAttr = new THREE.BufferAttribute(bcol, 3);
    bposAttr.setUsage(THREE.DynamicDrawUsage); bcolAttr.setUsage(THREE.DynamicDrawUsage);
    bg.setAttribute('position', bposAttr); bg.setAttribute('color', bcolAttr);
    root.add(new THREE.Points(bg, new THREE.PointsMaterial({ size: 0.09, map: dot, vertexColors: true, transparent: true, blending: ADD, depthWrite: false })));
    var shock = new THREE.Mesh(new THREE.RingGeometry(0.97, 1.0, 120), new THREE.MeshBasicMaterial({ color: 0xffc65a, transparent: true, blending: ADD, depthWrite: false, side: THREE.DoubleSide, opacity: 0 }));
    shock.rotation.x = -Math.PI / 2; shock.visible = false; root.add(shock);
    var shockT = 1, flash = 0, errFlash = 0;

    function burst() {
      for (var i = 0; i < BN; i++) {
        var u = Math.random() * TAU, v = Math.acos(2 * Math.random() - 1), sp = 1.2 + Math.random() * 2.6;
        bpos[i * 3] = 0; bpos[i * 3 + 1] = 0.1; bpos[i * 3 + 2] = 0.3;
        bvel[i * 3] = Math.sin(v) * Math.cos(u) * sp; bvel[i * 3 + 1] = Math.cos(v) * sp * 0.8 + 0.6; bvel[i * 3 + 2] = Math.sin(v) * Math.sin(u) * sp;
        blife[i] = 0.7 + Math.random() * 0.9;
      }
    }
    for (var bi = 0; bi < BN; bi++) blife[bi] = 0;

    // ----- ukuran layar -----
    var W = 1, Hh = 1;
    function resize() {
      W = window.innerWidth || 360; Hh = window.innerHeight || 640;
      renderer.setSize(W, Hh, false);
      camera.aspect = W / Hh; camera.updateProjectionMatrix();
      var visH = 2 * 7.2 * Math.tan(camera.fov * Math.PI / 360);
      var s = 0.46 * visH / 3.3;
      var visW = visH * camera.aspect;
      s = Math.min(s, visW / 2.6);
      root.scale.set(s, s, s);
      root.position.y = 0.13 * visH;
    }
    window.addEventListener('resize', resize); resize();

    // ----- status animasi -----
    var look = { x: 0, y: 0, tx: 0, ty: 0, next: 0 };
    var blink = { v: 0, next: 2 + Math.random() * 3, t: -1 };
    var jaw = 0, mouthT = 0, lastWord = -9, glitchUntil = 0, nextGlitch = 5 + Math.random() * 4;
    var spin = 1, spinT = 1, brow = 0, browT = 0, scanY = 0.2, scanDir = -1, amp = 0, time = 0;
    var fpsAcc = 0, fpsN = 0, degraded = false, last = performance.now();

    H.word = function (w) {
      var v = (String(w).match(/[aeiouAEIOU]/g) || []).length, l = String(w).length || 1;
      mouthT = clamp(0.35 + 0.65 * Math.min(1, v / 3) * Math.min(1, 0.55 + l / 8), 0, 1);
      lastWord = time;
    };
    H.setState = function (s) { H.state = s; };
    H.gift = function () {
      flash = 1; shockT = 0; shock.visible = true; burst(); browT = 1;
    };
    H.error = function () { errFlash = 1; };
    H.look = function (x, y) { look.tx = clamp(x, -1, 1); look.ty = clamp(y, -1, 1); };

    function updateBrows(raise, tilt) {
      for (var s = 0; s < 2; s++) {
        var sgn = s === 0 ? -1 : 1, line = s === 0 ? browL : browR, arr = line.geometry.attributes.position.array;
        for (var i = 0; i < browN; i++) {
          var u = i / (browN - 1), ax = 0.13 + u * 0.40, x = sgn * ax;
          var y = 0.43 + 0.05 * Math.sin(u * Math.PI) + raise * (0.04 + 0.04 * u) + tilt * (u - 0.5) * sgn * -0.5;
          arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = frontZ(x, y) + 0.04;
        }
        line.geometry.attributes.position.needsUpdate = true;
      }
    }
    function updateLips(open, smile, dropAll) {
      var au = lipU.geometry.attributes.position.array, ad = lipD.geometry.attributes.position.array;
      var ym = -0.675, wLip = sstep(-0.62, -0.92, ym - 0.012);
      for (var i = 0; i < lipN; i++) {
        var u = i / (lipN - 1) * 2 - 1, x = u * 0.31, e = 1 - u * u, sm = smile * 0.045 * u * u;
        var yu = ym + 0.012 + 0.018 * e + sm - 0.006 * Math.exp(-u * u * 40);
        var yd = ym - 0.012 - 0.02 * Math.pow(e, 0.8) + sm - open * (0.075 * Math.pow(e, 0.7)) - dropAll * wLip;
        au[i * 3] = x; au[i * 3 + 1] = yu; au[i * 3 + 2] = frontZ(x, ym) + 0.05;
        ad[i * 3] = x; ad[i * 3 + 1] = yd; ad[i * 3 + 2] = frontZ(x, ym) + 0.045 - open * 0.02;
      }
      lipU.geometry.attributes.position.needsUpdate = true; lipD.geometry.attributes.position.needsUpdate = true;
    }

    function frame(now) {
      requestAnimationFrame(frame);
      if (document.hidden) { last = now; return; }
      var dt = clamp((now - last) / 1000, 0, 0.05); last = now; time += dt;
      var st = H.state, speaking = st === 'speaking', thinking = st === 'thinking';

      // perf guard: turunkan resolusi bila lambat
      if (!degraded && time > 2) {
        fpsAcc += dt; fpsN++;
        if (fpsAcc > 3) {
          if (fpsN / fpsAcc < 24 && dpr > 1) { dpr = 1; renderer.setPixelRatio(1); renderer.setSize(W, Hh, false); }
          degraded = true;
        }
      }

      // warna
      var tc = speaking ? COLORS.speaking : thinking ? COLORS.thinking : COLORS.idle;
      target.setRGB(tc[0], tc[1], tc[2]);
      if (flash > 0) target.lerp(new THREE.Color(COLORS.gift[0], COLORS.gift[1], COLORS.gift[2]), clamp(flash, 0, 1));
      if (errFlash > 0) target.lerp(new THREE.Color(COLORS.error[0], COLORS.error[1], COLORS.error[2]), clamp(errFlash, 0, 1));
      color.lerp(target, 1 - Math.exp(-dt * 6));
      flash = Math.max(0, flash - dt * 0.55); errFlash = Math.max(0, errFlash - dt * 0.8);

      // mulut
      if (speaking && time - lastWord > 0.35) mouthT = Math.max(mouthT, 0.25 + 0.45 * Math.abs(Math.sin(time * 9.5) * Math.sin(time * 4.1)));
      if (!speaking) mouthT = 0;
      mouthT *= Math.exp(-dt * (time - lastWord < 0.35 ? 7 : 2.5));
      H.mouth += (mouthT - H.mouth) * (1 - Math.exp(-dt * 26));
      jaw = H.mouth;
      amp += ((speaking ? 0.25 + 0.75 * H.mouth : thinking ? 0.35 : 0.08) - amp) * (1 - Math.exp(-dt * 8));
      H.level = amp;

      // kedip & arah pandang
      blink.next -= dt;
      if (blink.next <= 0 && blink.t < 0) { blink.t = 0; blink.next = 2.5 + Math.random() * 3.5; }
      if (blink.t >= 0) { blink.t += dt / 0.16; blink.v = Math.sin(clamp(blink.t, 0, 1) * Math.PI); if (blink.t >= 1) { blink.t = -1; blink.v = 0; } }
      look.next -= dt;
      if (look.next <= 0) { look.next = 1.6 + Math.random() * 2.4; if (!H._userLook) { look.tx = (Math.random() - 0.5) * 1.2; look.ty = (Math.random() - 0.5) * 0.6; } }
      look.x += (look.tx - look.x) * (1 - Math.exp(-dt * 3)); look.y += (look.ty - look.y) * (1 - Math.exp(-dt * 3));

      // alis
      browT = Math.max(0, browT - dt * 0.6);
      var braiseT = thinking ? 0.7 : browT;
      brow += (braiseT - brow) * (1 - Math.exp(-dt * 8));
      updateBrows(brow + (speaking ? 0.15 * H.mouth : 0), thinking ? 0.7 : 0);
      updateLips(H.mouth, speaking ? 0.3 : 0.12 + flash * 0.6, jaw * 0.12);

      // rahang
      var jd = jaw * 0.2;
      for (var jr = 0; jr < jawRows.length; jr++) {
        var rr = jawRows[jr], dy = -jd * jawW[rr], base = rr * C;
        for (var kk = 0; kk < C; kk++) pos[(base + kk) * 3 + 1] = by[base + kk] + dy;
      }
      posAttr.needsUpdate = true;

      // pindai
      spinT = thinking ? 3.2 : speaking ? 1.5 : 1;
      spin += (spinT - spin) * (1 - Math.exp(-dt * 3));
      scanY += scanDir * dt * (0.55 + 0.5 * spin);
      if (scanY < -1.4) { scanY = -1.4; scanDir = 1; }
      if (scanY > 1.35) { scanY = 1.35; scanDir = -1; }

      // glitch
      nextGlitch -= dt;
      if (nextGlitch <= 0) { glitchUntil = time + 0.16; nextGlitch = 5 + Math.random() * 6; }
      var gl = time < glitchUntil;

      // warna vertex
      var cr = color.r, cg = color.g, cb = color.b, speakB = speaking ? 1.15 : 1;
      var gj = gl ? 0.55 + Math.random() * 0.8 : 1;
      for (var r2 = 0; r2 < R; r2++) {
        var yy = rowY[r2], dd = (yy - scanY) / 0.17;
        var it = rowFade[r2] * (0.40 + 0.95 * Math.exp(-dd * dd)) * (0.88 + 0.12 * Math.sin(yy * 14 - time * 2.2)) * gj * speakB;
        var b2 = r2 * C * 3;
        for (var k2 = 0; k2 < C; k2++) {
          var f = colF[k2] * it, o = b2 + k2 * 3;
          col[o] = cr * f; col[o + 1] = cg * f; col[o + 2] = cb * f;
        }
      }
      colAttr.needsUpdate = true;

      // gerak kepala
      var sway = Math.sin(time * 0.45) * 0.22;
      head.rotation.y += ((sway + look.x * 0.22) - head.rotation.y) * (1 - Math.exp(-dt * 4));
      head.rotation.x += ((look.y * -0.1 + (speaking ? Math.sin(time * 3) * 0.015 : 0) + (thinking ? 0.06 : 0)) - head.rotation.x) * (1 - Math.exp(-dt * 4));
      head.position.y = Math.sin(time * 0.9) * 0.025;
      root.position.x = gl ? (Math.random() - 0.5) * 0.08 : 0;

      // mata
      eyeMat.color.copy(color).lerp(new THREE.Color(1, 1, 1), 0.55);
      eyeMat.opacity = 0.7 + 0.3 * (1 - blink.v);
      var widen = 1 + flash * 0.5 + (thinking ? -0.12 : 0);
      eyes.scale.set(1, Math.max(0.05, (1 - blink.v * 0.95) * widen), 1);
      eyeL.children[1].position.set(look.x * 0.018, look.y * 0.012, 0.003);
      eyeR.children[1].position.set(look.x * 0.018, look.y * 0.012, 0.003);
      eyeL.userData.glow.material.color.copy(color); eyeR.userData.glow.material.color.copy(color);

      // garis bibir, alis, cincin pindai
      var lc = color.clone().lerp(new THREE.Color(1, 1, 1), 0.5);
      lipMat.color.copy(lc); browMat.color.copy(lc);
      scanMat.color.copy(color).lerp(new THREE.Color(1, 1, 1), 0.35);
      var sp2 = prof(scanY);
      scanRing.position.y = scanY; scanRing.scale.set(sp2.a + 0.07, 1, sp2.c + 0.07);
      scanRing.visible = sp2.a > 0.05;

      // proyektor & cincin
      beamMat.uniforms.uColor.value.copy(color); beamMat.uniforms.uTime.value = time; beamMat.uniforms.uAmp.value = amp;
      beam.rotation.y = time * 0.05;
      for (var bri = 0; bri < baseRings.length; bri++) {
        baseRings[bri].material.color.copy(color);
        baseRings[bri].rotation.y = time * (0.15 + bri * 0.12) * spin * (bri % 2 ? -1 : 1);
      }
      ticks.material.color.copy(color); ticks.rotation.y = -time * 0.12 * spin;
      disc.material.color.copy(color); disc.material.opacity = 0.4 + 0.25 * amp + flash * 0.3;
      halo.material.color.copy(color); halo.material.opacity = 0.24 + 0.14 * amp + flash * 0.25;
      ringA.material.color.copy(color); arcMat.color.copy(color);
      ringA.rotation.y = time * 0.35 * spin; ringB.rotation.z = -time * 0.5 * spin; ringC.rotation.z = time * 0.8 * spin;
      orbit.rotation.y = time * 0.08;
      var pulse = 1 + amp * 0.05 * Math.sin(time * 12);
      orbit.scale.set(pulse, pulse, pulse);

      // partikel
      pm.color.copy(color);
      for (var pi = 0; pi < PN; pi++) {
        ppos[pi * 3 + 1] += pvel[pi] * dt * (0.6 + spin * 0.5);
        if (ppos[pi * 3 + 1] > 1.9) resetP(pi, false);
      }
      pposAttr.needsUpdate = true;

      // ledakan gift
      var anyB = false;
      for (var bj = 0; bj < BN; bj++) {
        if (blife[bj] > 0) {
          anyB = true; blife[bj] -= dt;
          var dr = Math.exp(-dt * 1.6);
          bvel[bj * 3] *= dr; bvel[bj * 3 + 1] = bvel[bj * 3 + 1] * dr - dt * 0.4; bvel[bj * 3 + 2] *= dr;
          bpos[bj * 3] += bvel[bj * 3] * dt; bpos[bj * 3 + 1] += bvel[bj * 3 + 1] * dt; bpos[bj * 3 + 2] += bvel[bj * 3 + 2] * dt;
          var lf = clamp(blife[bj], 0, 1);
          bcol[bj * 3] = 1.0 * lf; bcol[bj * 3 + 1] = 0.78 * lf; bcol[bj * 3 + 2] = 0.35 * lf;
        } else { bcol[bj * 3] = 0; bcol[bj * 3 + 1] = 0; bcol[bj * 3 + 2] = 0; }
      }
      if (anyB) { bposAttr.needsUpdate = true; bcolAttr.needsUpdate = true; }
      if (shock.visible) {
        shockT += dt / 1.1;
        if (shockT >= 1) { shock.visible = false; }
        else { shock.position.y = baseY + shockT * 3.6; var ss = 1.0 + shockT * 0.55; shock.scale.set(ss, ss, ss); shock.material.opacity = Math.pow(1 - shockT, 1.5) * 0.95; }
      }

      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);
  };

  window.Holo = H;
})();
