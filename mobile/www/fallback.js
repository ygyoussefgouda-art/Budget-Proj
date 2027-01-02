// Back to the live site: on a tap, when the connection returns, when the app comes back to the screen, and now and then.
// ShellClient.java turns /retry into the site's address (this page doesn't know it).
function retry() {
  window.location.href = '/retry';
}
document.getElementById('retry').addEventListener('click', retry);
window.addEventListener('online', retry);
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible' && navigator.onLine) retry();
});
setInterval(function () {
  if (document.visibilityState === 'visible' && navigator.onLine) retry();
}, 15000);
