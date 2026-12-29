// Bannerul de cookies: apare până când vizitatorul alege Accept sau Refuz.
const banner = document.getElementById("banner-cookies");
banner.hidden = document.cookie.includes("acord_cookies=");

banner.querySelectorAll("button").forEach((buton) => {
  buton.addEventListener("click", () => {
    const zile = 180;
    document.cookie = `acord_cookies=${buton.dataset.acord}; max-age=${zile * 24 * 3600}; path=/; samesite=lax`;
    banner.hidden = true;
  });
});

// Pe pagina „Politica de cookies” alegerea poate fi schimbată.
document.getElementById("schimba-acordul")?.addEventListener("click", () => {
  banner.hidden = false;
});

// Cere confirmare înainte de ștergerile din administrare.
document.querySelectorAll("form[data-confirma]").forEach((formular) => {
  formular.addEventListener("submit", (eveniment) => {
    if (!confirm(formular.dataset.confirma)) eveniment.preventDefault();
  });
});

// După primul clic, butonul comenzii se oprește, ca un dublu clic să nu trimită două comenzi.
document.getElementById("formular-comanda")?.addEventListener("submit", (eveniment) => {
  eveniment.target.querySelector("button").disabled = true;
});
