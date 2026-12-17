(()=>{"use strict";
const mode=matchMedia("(display-mode: standalone)"),ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
let promptEvent=null,installed=false;
const standalone=()=>mode.matches||navigator.standalone===true||matchMedia("(display-mode: fullscreen)").matches;
const buttons=()=>document.querySelectorAll("[data-pakkom-install]");
function refresh(){const hide=standalone()||installed;buttons().forEach(b=>b.hidden=hide);const d=document.getElementById("pakkomInstallDialog");if(hide&&d?.open)d.close();}
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();promptEvent=e;refresh()});
window.addEventListener("appinstalled",()=>{installed=true;promptEvent=null;refresh()});
mode.addEventListener?.("change",refresh);window.addEventListener("pageshow",refresh);
document.addEventListener("DOMContentLoaded",()=>{const d=document.getElementById("pakkomInstallDialog"),action=document.getElementById("pakkomInstallAction"),help=document.getElementById("pakkomInstallHelp");
function open(){if(standalone()||installed)return;action.hidden=!promptEvent;help.textContent=promptEvent?"Instal langsung melalui perangkat Anda.":ios?"Di Safari, ketuk Bagikan, lalu Tambah ke Layar Utama.":"Buka menu browser, lalu pilih Instal aplikasi atau Tambahkan ke layar utama jika tersedia.";d.showModal();}
buttons().forEach(b=>b.addEventListener("click",open));document.getElementById("pakkomInstallClose").onclick=()=>d.close();action.onclick=async()=>{if(!promptEvent)return;const e=promptEvent;promptEvent=null;action.disabled=true;try{await e.prompt();const choice=await e.userChoice;if(choice.outcome==="accepted"){installed=true;d.close();}}catch{help.textContent="Instalasi belum berhasil. Gunakan menu browser."}finally{action.disabled=false;action.hidden=true;refresh();}};refresh();});
})();