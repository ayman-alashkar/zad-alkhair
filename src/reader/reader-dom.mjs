/* عناصر صفحة القارئ الثابتة التي تستعملها أقسامه كلها. */
export const track=document.getElementById("track");
export const loading=document.getElementById("loading");
export const menu=document.getElementById("ayahMenu");
export const toast=document.getElementById("toast");
export const notice=document.getElementById("notice");
export const audio=document.getElementById("audio");
export const audioPreload=document.getElementById("audioPreload");
audio.preload="auto";audioPreload.preload="auto";
audioPreload.volume=0;
