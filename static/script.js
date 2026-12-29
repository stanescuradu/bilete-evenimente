// bannerul apare pana alegi Accept sau Refuz
const banner = document.getElementById("banner-cookies");
banner.hidden = document.cookie.includes("acord_cookies=");

banner.querySelectorAll("button").forEach((buton) => {
  buton.addEventListener("click", () => {
    const zile = 180;
    document.cookie = `acord_cookies=${buton.dataset.acord}; max-age=${zile * 24 * 3600}; path=/; samesite=lax`;
    banner.hidden = true;
  });
});

document.getElementById("schimba-acordul")?.addEventListener("click", () => {
  banner.hidden = false;
});

document.querySelectorAll("form[data-confirma]").forEach((formular) => {
  formular.addEventListener("submit", (eveniment) => {
    if (!confirm(formular.dataset.confirma)) eveniment.preventDefault();
  });
});

// un dublu clic ar trimite doua comenzi
document.getElementById("formular-comanda")?.addEventListener("submit", (eveniment) => {
  eveniment.target.querySelector("button").disabled = true;
});
