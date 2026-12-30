const input = document.getElementById("key"), notice = document.getElementById("notice");
const buttons = [document.getElementById("save"), document.getElementById("disable")];
async function act(disable) {
  notice.textContent = "";
  buttons.forEach(b => b.disabled = true);
  try {
    const result = disable ? await window.fortifiedAiSetup.disable() : await window.fortifiedAiSetup.save(input.value, document.getElementById("auto").checked);
    input.value = "";
    notice.textContent = result.ok ? "Restarting Command Center…" : result.error;
  } catch {
    input.value = "";
    notice.textContent = "Settings could not be saved. Try again.";
  } finally { buttons.forEach(b => b.disabled = false); }
}
buttons[0].onclick = () => act(false);
buttons[1].onclick = () => act(true);
