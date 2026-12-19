export function createPrint(element, texture, labels = []) {
  const canvas = texture.image;
  const ctx = canvas.getContext("2d");
  let scale = 1;
  let marks = [];
  let captions = [];
  let width = 0;
  let height = 0;
  let captionWidth = 0;

  function measure(face, followsSeam = false) {
    const projected = element.style.transform;
    element.style.transform = "none";
    const bounds = element.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    scale = Math.max(1.5, Math.min(2, devicePixelRatio || 1));
    const pixelWidth = Math.ceil(width * scale);
    const pixelHeight = Math.ceil(height * scale);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      texture.dispose();
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const range = document.createRange();
    const markedNodes = followsSeam ? [] : element.querySelectorAll("[data-print], [data-print-box], [data-print-icon]");
    marks = Array.from(markedNodes).filter(node => node.getClientRects().length).map(node => {
      const box = node.getBoundingClientRect();
      const lines = [];
      let icon;
      if (node.hasAttribute("data-print-icon")) {
        const path = new Path2D();
        for (const shape of node.querySelectorAll("path, circle")) {
          if (shape.localName === "path") path.addPath(new Path2D(shape.getAttribute("d")));
          else {
            const x = Number(shape.getAttribute("cx"));
            const y = Number(shape.getAttribute("cy"));
            const radius = Number(shape.getAttribute("r"));
            path.moveTo(x + radius, y);
            path.arc(x, y, radius, 0, 2 * Math.PI);
          }
        }
        icon = { path, viewBox: node.viewBox.baseVal };
      }
      const text = node.firstChild;
      if (node.hasAttribute("data-print") && text?.nodeType === Node.TEXT_NODE) {
        const value = text.textContent;
        for (let i = 0; i < value.length; i++) {
          range.setStart(text, i);
          range.setEnd(text, i + 1);
          const rect = range.getBoundingClientRect();
          let line = lines.at(-1);
          if (!line || Math.abs(rect.top - line.top) > .5) {
            line = { top: rect.top, x: rect.left - bounds.left, y: rect.top - bounds.top, height: rect.height, text: "" };
            lines.push(line);
          }
          line.text += value[i];
        }
      }
      return { node, lines, icon, x: box.left - bounds.left, y: box.top - bounds.top, w: box.width, h: box.height };
    });
    captions = labels.map(label => {
      const style = getComputedStyle(label);
      const edge = style.getPropertyValue("--label-edge").trim();
      const xs = face.map(([x]) => x);
      const ys = face.map(([, y]) => y);
      return {
        text: label.textContent,
        font: `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
        letterSpacing: style.letterSpacing,
        strokeWidth: Math.max(1, parseFloat(style.fontSize) * .017),
        edgeGap: parseFloat(style.getPropertyValue("--label-edge-gap")),
        strokeColor: style.color,
        followsSeam,
        angle: followsSeam ? Math.PI : (parseFloat(style.getPropertyValue("--label-angle")) || 0) * Math.PI / 180,
        edge: followsSeam ? "top" : edge,
        x: followsSeam ? width / 2 : ({ left: Math.min(...xs), right: Math.max(...xs) }[edge]
          ?? width * parseFloat(style.getPropertyValue("--label-x")) / 100),
        y: followsSeam ? 0 : ({ top: Math.min(...ys), bottom: Math.max(...ys) }[edge]
          ?? height * parseFloat(style.getPropertyValue("--label-y")) / 100),
      };
    });
    element.style.transform = projected;
    draw();
  }

  function draw() {
    if (!width || !height) return;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    for (const { text, font, letterSpacing, strokeWidth, edgeGap, strokeColor, followsSeam, angle, edge, x, y } of captions) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.font = font;
      ctx.lineWidth = strokeWidth * 2;
      ctx.strokeStyle = strokeColor;
      if ("letterSpacing" in ctx) ctx.letterSpacing = letterSpacing;
      const ink = ctx.measureText(text);
      captionWidth = ink.width + strokeWidth;
      const alignGlyphBottom = followsSeam || edge === "bottom"
        || (edge === "left" && angle > 0) || (edge === "right" && angle < 0);
      const inset = strokeWidth + edgeGap;
      const baseline = alignGlyphBottom
        ? -ink.actualBoundingBoxDescent - inset
        : ink.actualBoundingBoxAscent + inset;
      ctx.strokeText(text, 0, baseline);
      // Subtract the filled silhouette so stroke segments inside joined strokes disappear.
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "#000";
      ctx.fillText(text, 0, baseline);
      ctx.restore();
    }
    ctx.restore();
    for (const { node, lines, icon, x, y, w, h } of marks) {
      const style = getComputedStyle(node);
      if (icon) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(w / icon.viewBox.width, h / icon.viewBox.height);
        ctx.translate(-icon.viewBox.x, -icon.viewBox.y);
        ctx.strokeStyle = style.getPropertyValue("--print-ink").trim() || style.color;
        ctx.lineWidth = parseFloat(style.strokeWidth);
        ctx.lineCap = style.strokeLinecap;
        ctx.lineJoin = style.strokeLinejoin;
        ctx.stroke(icon.path);
        ctx.restore();
      }
      if (node.hasAttribute("data-print-box")) {
        ctx.fillStyle = style.getPropertyValue("--print-bg").trim();
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, parseFloat(style.borderTopLeftRadius) || 0);
        ctx.fill();
      }
      if (!lines.length) continue;
      ctx.font = `${style.fontWeight} ${style.fontSize} Inter, system-ui, sans-serif`;
      ctx.textBaseline = "alphabetic";
      if ("letterSpacing" in ctx) ctx.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
      for (const line of lines) {
        const metrics = ctx.measureText(line.text);
        const fontHeight = metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent;
        const baseline = line.y + (line.height - fontHeight) / 2 + metrics.fontBoundingBoxAscent;
        ctx.fillStyle = style.getPropertyValue("--print-ink").trim() || "#e2e2e6";
        ctx.fillText(line.text, line.x, baseline);
        if (style.textDecorationLine.includes("underline")) {
          ctx.fillRect(line.x, baseline + parseFloat(style.fontSize) * .23, metrics.width, 1);
        }
      }
    }
    texture.needsUpdate = true;
  }

  return { measure, draw, get captionWidth() { return captionWidth; } };
}
