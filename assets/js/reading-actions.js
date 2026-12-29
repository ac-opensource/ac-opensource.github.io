(() => {
  "use strict";

  const key = "ac.blog.bookmarks.v1";
  const legacyKey = "ac_blog_bookmarks_v1";
  const timers = new WeakMap();

  function save(bookmarks) {
    try {
      localStorage.setItem(key, JSON.stringify([...bookmarks].sort()));
      localStorage.removeItem(legacyKey);
      return true;
    } catch {
      return false;
    }
  }

  function read() {
    const bookmarks = new Set();
    try {
      const legacy = localStorage.getItem(legacyKey);
      for (const raw of [localStorage.getItem(key), legacy]) {
        if (!raw) continue;
        let values;
        try {
          values = JSON.parse(raw);
        } catch {
          continue;
        }
        if (!Array.isArray(values)) continue;
        for (const value of values) {
          const slug = String(value || "").trim();
          if (slug) bookmarks.add(slug);
        }
      }
      if (legacy) save(bookmarks);
      return bookmarks;
    } catch {
      return null;
    }
  }

  function toggle(slug, button) {
    const bookmarks = read();
    if (bookmarks?.has(slug)) bookmarks.delete(slug);
    else bookmarks?.add(slug);
    const error = button.parentElement.querySelector("[data-bookmark-error]");
    if (bookmarks && save(bookmarks)) {
      error?.remove();
      return bookmarks;
    }
    if (!error) {
      const message = document.createElement("span");
      message.setAttribute("role", "status");
      message.dataset.bookmarkError = "";
      button.parentElement.append(message);
      message.textContent = "Couldn’t update saved reading. Check your browser’s site storage and try again.";
    }
    return null;
  }

  function watch(update) {
    const refresh = () => {
      const bookmarks = read();
      if (bookmarks) update(bookmarks);
    };
    window.addEventListener("storage", event => {
      if (event.key === null || event.key === key || event.key === legacyKey) refresh();
    });
    window.addEventListener("pageshow", event => {
      if (event.persisted) refresh();
    });
    refresh();
  }

  function confirmShare(button, message) {
    button.textContent = message;
    timers.set(button, window.setTimeout(() => {
      button.textContent = "Share";
      timers.delete(button);
    }, 2000));
  }

  async function share({ slug, title }, button) {
    if (button.getAttribute("aria-busy") === "true") return;
    const url = new URL("/blog/" + encodeURIComponent(slug) + ".html", window.location.origin).href;
    window.clearTimeout(timers.get(button));
    button.textContent = "Share";
    button.setAttribute("aria-busy", "true");
    try {
      if (navigator.share) {
        try {
          await navigator.share({ title, url });
          confirmShare(button, "Shared");
          return;
        } catch (error) {
          if (error?.name === "AbortError") return;
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        confirmShare(button, "Copied");
      } catch {
        window.prompt("Copy link", url);
      }
    } finally {
      button.removeAttribute("aria-busy");
    }
  }

  const slug = document.currentScript.dataset.articleSlug;
  if (!slug) {
    window.ReadingActions = Object.freeze({ watch, toggle, share });
    return;
  }

  const shareButton = document.getElementById("share-post-button");
  const bookmarkButton = document.getElementById("bookmark-post-button");
  const title = document.getElementById("post-title").textContent;
  shareButton.setAttribute("aria-live", "polite");
  shareButton.addEventListener("click", () => share({ slug, title }, shareButton));
  shareButton.hidden = false;

  function showBookmark(bookmarks) {
    const active = bookmarks.has(slug);
    bookmarkButton.textContent = active ? "[BOOKMARKED]" : "[BOOKMARK]";
    bookmarkButton.setAttribute("aria-pressed", String(active));
    bookmarkButton.setAttribute("aria-label", active
      ? "Bookmarked — remove from saved reading"
      : "Bookmark — save for later reading");
  }

  showBookmark(new Set());
  watch(showBookmark);
  bookmarkButton.addEventListener("click", () => {
    const bookmarks = toggle(slug, bookmarkButton);
    if (bookmarks) showBookmark(bookmarks);
  });
  bookmarkButton.hidden = false;
})();
