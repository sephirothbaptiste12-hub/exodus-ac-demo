/* Send the temporary GitHub Pages copy to the same-origin guest page on Funnel.
 * Browsers on the tailnet resolve the Funnel host to a private Tailscale IP,
 * which can block a cross-origin call from a public page. A top-level redirect
 * avoids that and keeps one canonical guest URL.
 */
(function () {
  "use strict";
  var host = String((window.location && window.location.hostname) || "").toLowerCase();
  if (host !== "sephirothbaptiste12-hub.github.io") return;
  var target = "https://laptop-u2pr2988.tail944cd4.ts.net:8443/guest/";
  var suffix = (window.location.search || "") + (window.location.hash || "");
  window.location.replace(target + suffix);
})();
