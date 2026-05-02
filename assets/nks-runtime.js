(function () {
  if (typeof window.NKS_USE_MOCK === "undefined") window.NKS_USE_MOCK = false;
  if (typeof window.NKS_API_BASE_URL === "undefined" || !window.NKS_API_BASE_URL) {
    if (typeof location !== "undefined" && (location.protocol === "http:" || location.protocol === "https:")) {
      window.NKS_API_BASE_URL = location.origin + "/api";
    } else {
      window.NKS_API_BASE_URL = "http://127.0.0.1:8010/api";
    }
  }
})();
