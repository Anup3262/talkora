const password = document.getElementById("password");
const toggle = document.querySelector(".secret button");
toggle.hidden = false;
toggle.addEventListener("click", () => {
  const visible = password.type === "password";
  password.type = visible ? "text" : "password";
  toggle.textContent = visible ? "Hide" : "Show";
  toggle.setAttribute("aria-label", toggle.textContent + " password");
});
