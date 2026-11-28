if (new URLSearchParams(location.search).has('wallpaper')) {
  import('./wallpaper.js');
} else {
  import('./app.js');
}
