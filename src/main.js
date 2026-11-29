const params = new URLSearchParams(location.search);
if (params.has('wallpaper') || params.has('screensaver')) {
  import('./wallpaper.js');
} else {
  import('./app.js');
}
