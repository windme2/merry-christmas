"use client";

import { useEffect, useRef } from "react";

// Coordinates and joints are in the original 1672 × 941 stage illustration.
const parts = [
  {
    name: "left-twig", x: 208, y: 660, width: 92, height: 72, joint: [282, 716],
    path: `M280 723 L251 697 L229 697 Q223 694 229 690 L245 690
      L225 676 Q222 667 232 670 L248 684 L247 670 Q250 665 254 669
      L256 690 L286 711 Q291 715 280 723 Z`,
  },
  {
    name: "right-twig", x: 388, y: 632, width: 72, height: 76, joint: [401, 694],
    path: `M397 691 Q410 680 417 666 L414.5 647 Q418 640 421 647
      L422 657 L432 643 Q437 638 441 646 L429 661 L441 658
      Q448 660 443 664 L425 670 L406 698 Z`,
  },
  {
    name: "reindeer", x: 1260, y: 550, width: 210, height: 190, joint: [1340, 717],
    path: `M1292 710 Q1270 686 1294 664 Q1278 656 1283 632 Q1285 622 1296 627
      Q1309 629 1316 641 L1321 639 L1316 628 Q1295 622 1299 610 Q1302 605 1309 609
      Q1305 586 1318 578 Q1331 572 1330 588 Q1345 566 1355 577 Q1361 584 1347 595
      Q1337 603 1333 615 Q1346 609 1350 616 Q1354 624 1336 629 L1336 635
      Q1360 633 1377 644 L1382 640 Q1370 627 1379 622 Q1388 619 1391 632
      Q1396 629 1398 619 Q1372 615 1379 606 Q1383 600 1392 605 L1401 616
      Q1403 606 1398 596 Q1394 584 1405 578 Q1416 576 1419 593
      Q1423 607 1415 625 Q1426 624 1432 612 Q1441 596 1450 606
      Q1458 615 1441 632 Q1430 644 1401 648 L1390 657 L1395 662
      Q1414 648 1443 661 Q1451 667 1435 681 Q1418 695 1400 685
      Q1406 714 1386 727 Q1352 723 1292 710 Z
      M1323 602 L1329 590 L1324 609 Z`,
  },
];

// Extend the nearby scenery into the narrow strips uncovered by a moving joint.
// This is done once per part at native resolution, never in the animation loop.
function fillBehind(context: CanvasRenderingContext2D, path: Path2D) {
  const { width, height } = context.canvas;
  const pixels = context.getImageData(0, 0, width, height);
  const rgba = pixels.data;
  context.clearRect(0, 0, width, height);
  context.fill(path, "evenodd");
  context.lineWidth = 4;
  context.lineJoin = "round";
  context.stroke(path);
  // 0 is scenery, 1 is hidden, 2 is queued. Flood inward from the outline.
  const mask = context.getImageData(0, 0, width, height).data;
  for (let i = 3; i < mask.length; i += 4) mask[i] = mask[i] ? 1 : 0;
  const offsets = [-4, 4, -width * 4, width * 4];
  const boundary: number[] = [];
  for (let i = 3; i < mask.length; i += 4) {
    if (mask[i] && offsets.some((d) => !mask[i + d])) {
      mask[i] = 2;
      boundary.push(i);
    }
  }
  for (let j = 0; j < boundary.length; j++) {
    const i = boundary[j];
    let count = 0, red = 0, green = 0, blue = 0;
    for (const offset of offsets) {
      const at = i + offset;
      if (mask[at]) continue;
      red += rgba[at - 3];
      green += rgba[at - 2];
      blue += rgba[at - 1];
      count++;
    }
    if (!count) continue;
    rgba[i - 3] = red / count;
    rgba[i - 2] = green / count;
    rgba[i - 1] = blue / count;
    mask[i] = 0;
    for (const d of offsets) {
      if (mask[i + d] !== 1) continue;
      mask[i + d] = 2;
      boundary.push(i + d);
    }
  }
  context.putImageData(pixels, 0, 0);
}

function Joint({ part }: { part: typeof parts[number] }) {
  const root = useRef<HTMLDivElement>(null);
  const { name, x, y, width, height, joint, path } = part;

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const [base, moving] = element.querySelectorAll("canvas");
    const background = base.getContext("2d");
    const sprite = moving.getContext("2d");
    if (!background || !sprite) return;
    const scene = new Image();
    scene.onload = () => {
      const shape = new Path2D();
      shape.addPath(new Path2D(path), new DOMMatrix().translate(-x, -y));
      background.drawImage(scene, -x, -y);
      fillBehind(background, shape);
      sprite.save();
      sprite.clip(shape, "evenodd");
      sprite.drawImage(scene, -x, -y);
      sprite.restore();
    };
    scene.src = "/merry-christmas-stage.webp";
    return () => { scene.onload = null; };
  }, [x, y, path]);

  return (
    <div className={`winter-joint ${name}`} ref={root} style={{
      left: `${100 * x / 1672}%`, top: `${100 * y / 941}%`,
      width: `${100 * width / 1672}%`, height: `${100 * height / 941}%`,
    }}>
      <canvas width={width} height={height} />
      <canvas width={width} height={height} style={{
        transformOrigin: `${100 * (joint[0] - x) / width}% ${100 * (joint[1] - y) / height}%`,
      }} />
    </div>
  );
}

export default function WinterCharacters() {
  return parts.map((part) => <Joint key={part.name} part={part} />);
}
