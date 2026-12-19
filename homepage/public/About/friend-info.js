// Site information is usable independently of the optional 3D star field.
export function attachFriendCopy(info) {
  for (const button of info.querySelectorAll("[data-friend-copy]")) {
    const feedback = button.nextElementSibling;
    let reset;
    button.addEventListener("click", async () => {
      const card = button.closest(".friend-info-card");
      const fields = [...card.querySelectorAll("dt, p")];
      const copy = fields.map(field => {
        const value = field.matches("dt") ? field.nextElementSibling.textContent.trim() : "";
        return value ? `${field.textContent.trim()}\t${value}` : field.textContent.trim();
      }).join("\n");
      let copied = false;
      try {
        await navigator.clipboard.writeText(copy);
        copied = true;
      } catch { /* Report clipboard failures without changing the page selection. */ }
      clearTimeout(reset);
      const english = document.documentElement.lang === "en";
      button.dataset.copyStatus = copied ? "success" : "failure";
      feedback.textContent = copied ? (english ? "Copied" : "已复制") : (english ? "Copy failed" : "复制失败");
      reset = setTimeout(() => {
        delete button.dataset.copyStatus;
        feedback.textContent = "";
      }, 1600);
    });
  }
}
