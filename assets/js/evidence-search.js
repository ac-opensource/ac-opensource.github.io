(function () {
  "use strict";

  var INDEX_URL = "/assets/data/search-index.json";
  var form = document.querySelector("[data-evidence-search-form]");
  var input = document.querySelector("[data-evidence-search-input]");
  var results = document.querySelector("[data-evidence-search-results]");
  var status = document.querySelector("[data-evidence-search-status]");
  var empty = document.querySelector("[data-evidence-search-empty]");
  var navigation = document.querySelector("[data-search-navigation]");
  var resultsRegion = document.querySelector(".evidence-search__results");
  var resultsTitle = document.getElementById("results-title");
  var readout = document.querySelector("[data-search-readout]");
  var searchLink = document.querySelector("[data-site-search-link]");
  var edit = document.querySelector("[data-search-edit]");
  var retry = document.querySelector("[data-search-retry]");
  var filters = document.querySelector("[data-search-filters]");
  if (!form || !input || !results || !status || !empty || !navigation) return;

  document.documentElement.classList.replace("no-js", "has-js");
  if (searchLink) {
    searchLink.setAttribute("href", "#evidence-query");
    searchLink.setAttribute("aria-label", "Focus evidence search");
  }
  var documents = [];
  var pendingQuery = null;
  var pendingReveal = false;
  var ready = false;
  var loading = false;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var routeMotionTimer = 0;
  var revealFrame = 0;

  function setPhase(phase, count) {
    navigation.dataset.searchPhase = phase;
    edit.hidden = phase !== "results" && phase !== "empty";
    retry.hidden = phase !== "error";
    if (phase !== "results") filters.hidden = true;
    if (!readout) return;
    readout.textContent = {
      idle: "INDEX READY",
      loading: "INDEXING",
      results: count + (count === 1 ? " MATCH" : " MATCHES"),
      empty: "NO MATCH",
      error: "INDEX UNAVAILABLE"
    }[phase] || "INDEX READY";
  }

  function clearRouteMotion() {
    window.clearTimeout(routeMotionTimer);
    routeMotionTimer = 0;
    delete navigation.dataset.searchMotion;
  }

  function signalRouteMotion() {
    clearRouteMotion();
    if (reduceMotion.matches) return;
    // Restart the short route-acquisition sequence for an intentional query.
    // The geometry remains static at rest; there is no ambient animation loop.
    void navigation.offsetWidth;
    navigation.dataset.searchMotion = "routing";
    routeMotionTimer = window.setTimeout(clearRouteMotion, 720);
  }

  function revealResults() {
    if (!resultsRegion) return;
    revealFrame = window.requestAnimationFrame(function () {
      var topbar = document.querySelector(".search-topbar");
      // Reserve the same header space whether the current shell scrolls or
      // sticks. This keeps the result heading clear during shared-nav changes.
      var topOffset = topbar ? topbar.getBoundingClientRect().height + 16 : 16;
      var targetTop = window.scrollY + resultsRegion.getBoundingClientRect().top - topOffset;
      window.scrollTo({ top: Math.max(0, targetTop), behavior: "auto" });
      if (resultsTitle) resultsTitle.focus({ preventScroll: true });
    });
  }

  if (typeof reduceMotion.addEventListener === "function") {
    reduceMotion.addEventListener("change", function (event) {
      if (event.matches) clearRouteMotion();
    });
  }

  function normalize(value) {
    return String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC");
  }

  function tokensFor(query) {
    return [...new Set(normalize(query).match(/\.?[\p{L}\p{N}]+(?:\.[\p{L}\p{N}]+)*(?:\+\+|#)?/gu) || [])].filter(function (token) {
      return token.length > 1;
    });
  }

  function findTerm(text, term, from = 0) {
    var index = text.indexOf(term, from);
    if (term.length > 2) return index;
    while (index >= 0 && /[\p{L}\p{N}]/u.test(text.charAt(index - 1) + text.charAt(index + term.length))) {
      index = text.indexOf(term, index + term.length);
    }
    return index;
  }

  function occurrences(haystack, needle) {
    if (!needle) return 0;
    var count = 0;
    var from = 0;
    while ((from = findTerm(haystack, needle, from)) >= 0) {
      count += 1;
      from += needle.length;
    }
    return count;
  }

  function separateProjects(record) {
    if (record.type !== "Portfolio") return [record];
    var projects = [];
    var sections = record.sections.filter(function (section) {
      if (!section.id?.startsWith("project-")) return true;
      projects.push({ ...record, title: section.title, description: "", sections: [section] });
      return false;
    });
    return sections.length ? [{ ...record, sections }, ...projects] : projects;
  }

  function prepare(record) {
    var title = normalize(record.title);
    var description = normalize(record.description);
    var sections = record.sections.map(function (section) {
      return { source: section, title: normalize(section.title), text: normalize(section.text) };
    });
    var allText = [title, description, ...sections.map(section => section.text)].join(" ");
    return { source: record, title, description, sections, allText };
  }

  function sectionScore(section, phrase, tokens) {
    var score = findTerm(section.title, phrase) >= 0 ? 72 : 0;
    if (section.title === phrase) score += 36;
    tokens.forEach(function (token) {
      score += occurrences(section.title, token) * 18;
      var mentions = occurrences(section.text, token);
      if (mentions) score += 6 + Math.min(mentions, 8) * 3;
    });
    if (score && section.source.id?.startsWith("experience-")) score += 1;
    return score;
  }

  function rank(record, phrase, tokens) {
    if (!tokens.length || !tokens.every(token => findTerm(record.allText, token) >= 0)) return null;

    var bestSection;
    var bestSectionScore = -1;
    record.sections.forEach(function (section) {
      var score = sectionScore(section, phrase, tokens);
      if (score > bestSectionScore) {
        bestSection = section.source;
        bestSectionScore = score;
      }
    });
    var score = bestSectionScore + (findTerm(record.title, phrase) >= 0 ? 100 : 0)
      + (findTerm(record.description, phrase) >= 0 ? 35 : 0);
    tokens.forEach(function (token) {
      score += occurrences(record.title, token) * 28;
      score += occurrences(record.description, token) * 7;
    });
    return { documentRecord: record.source, section: bestSection, score: score };
  }

  function snippetFor(match, tokens) {
    var section = match.section;
    var summary = match.documentRecord.description;
    var source = String(section.text || "").replace(/\s+/g, " ").trim();
    if (source.startsWith(section.title)) source = source.slice(section.title.length).trim();
    if ((section.id === "post-title" || section.id === "resume-name") && summary) {
      var introduction = normalize(section.title + " " + summary);
      if (tokens.some(token => findTerm(introduction, token) >= 0)) source = summary;
    }
    source = (source || summary || "").normalize("NFC");
    if (source.length <= 250) return source;
    var normalized = normalize(source);
    var positions = tokens.map(token => findTerm(normalized, token)).filter(index => index >= 0);
    var center = positions.length ? Math.min.apply(Math, positions) : 0;
    var start = Math.max(0, center - 95);
    var end = Math.min(source.length, start + 250);
    if (start > 0) {
      var boundary = source.indexOf(" ", start);
      start = boundary >= 0 && boundary < center ? boundary + 1 : start;
    }
    if (end < source.length) {
      var lastSpace = source.lastIndexOf(" ", end);
      end = lastSpace > start ? lastSpace : end;
    }
    return (start ? "…" : "") + source.slice(start, end) + (end < source.length ? "…" : "");
  }

  function appendHighlighted(node, text, tokens) {
    var source = String(text || "").normalize("NFC");
    var lowered = normalize(source);
    var cursor = 0;
    while (cursor < source.length) {
      var next = null;
      tokens.forEach(function (token) {
        var index = findTerm(lowered, token, cursor);
        if (index >= 0 && (!next || index < next.index || (index === next.index && token.length > next.token.length))) {
          next = { index: index, token: token };
        }
      });
      if (!next) {
        node.append(document.createTextNode(source.slice(cursor)));
        break;
      }
      if (next.index > cursor) node.append(document.createTextNode(source.slice(cursor, next.index)));
      var mark = document.createElement("mark");
      mark.textContent = source.slice(next.index, next.index + next.token.length);
      node.append(mark);
      cursor = next.index + next.token.length;
    }
  }

  function syncQueryUrl(canonical, scope) {
    var url = new URL(window.location.href);
    var current = url.searchParams.get("q") || "";
    var currentScope = url.searchParams.get("scope") || "all";
    if (canonical) url.searchParams.set("q", canonical);
    else url.searchParams.delete("q");
    if (scope !== "all") url.searchParams.set("scope", scope);
    else url.searchParams.delete("scope");
    url.searchParams.delete("focus");
    if (url.hash === "#evidence-query") url.hash = "";
    if (url.href === window.location.href) return;
    var method = current === canonical && currentScope === scope ? "replaceState" : "pushState";
    window.history[method]({ q: canonical || null, scope }, "", url);
  }

  function scopeFor(record) {
    if (record.type === "Portfolio" || record.type === "Case study") return "work";
    if (record.type === "Writing" || record.type === "Writing archive") return "writing";
    return "profile";
  }

  function filterResults(matches, requested) {
    var counts = { all: matches.length, work: 0, writing: 0, profile: 0 };
    matches.forEach(match => counts[scopeFor(match.documentRecord)]++);
    var scope = Object.hasOwn(counts, requested) && counts[requested] ? requested : "all";
    filters.hidden = [counts.work, counts.writing, counts.profile].filter(Boolean).length < 2;
    filters.querySelectorAll("button").forEach(function (button) {
      var key = button.dataset.scope;
      button.hidden = !counts[key];
      button.setAttribute("aria-pressed", String(key === scope));
      button.querySelector("span").textContent = counts[key];
    });
    return scope === "all" ? matches : matches.filter(match => scopeFor(match.documentRecord) === scope);
  }

  function destination(record, section) {
    var node = section.id?.match(/^profile-map-evidence-([\w-]+)$/);
    if (record.url === "/about.html" && node) return record.url + "?node=" + node[1] + "#profile-map";
    return record.url + (section.id ? "#" + encodeURIComponent(section.id) : "");
  }

  function render(query, options) {
    options = options || {};
    query = String(query || "").slice(0, 160);
    var canonical = query.trim();
    var tokens = tokensFor(canonical);
    var params = new URLSearchParams(window.location.search);
    var scope = options.scope || (canonical && params.get("q") === canonical && params.get("scope")) || "all";
    window.cancelAnimationFrame(revealFrame);
    results.replaceChildren();
    if (!options.preserveInput) input.value = query;
    if (options.history !== false) syncQueryUrl(canonical, scope);
    if (!canonical) {
      pendingQuery = ready ? null : "";
      pendingReveal = false;
      empty.hidden = true;
      status.textContent = ready ? "Enter a project, skill or topic to get started." : "Loading search…";
      clearRouteMotion();
      setPhase(ready ? "idle" : "loading");
      if (options.reveal) input.focus({ preventScroll: true });
      if (!ready) loadIndex();
      return;
    }
    if (!ready) {
      pendingQuery = canonical;
      pendingReveal = options.reveal === true;
      empty.hidden = true;
      status.textContent = "Loading search…";
      clearRouteMotion();
      setPhase("loading");
      loadIndex();
      return;
    }
    pendingQuery = null;

    var phrase = tokens.join(" ");
    var matches = documents.map(record => rank(record, phrase, tokens))
      .filter(Boolean)
      .sort(function (left, right) {
        return right.score - left.score || left.documentRecord.title.localeCompare(right.documentRecord.title);
      });
    var ranked = filterResults(matches, scope);

    var fragment = document.createDocumentFragment();
    ranked.forEach(function (match, index) {
      var record = match.documentRecord;
      var item = document.createElement("li");
      item.className = "evidence-result";
      item.style.setProperty("--result-index", String(Math.min(index, 5)));
      var meta = document.createElement("p");
      meta.className = "evidence-result__meta";
      var label = { "/resume.html": "Résumé", "/about.html": "About", "/": "Home", "/signals.html": "Signals" }[record.url];
      meta.textContent = label || record.type;
      if (record.date) {
        var date = document.createElement("time");
        date.dateTime = date.textContent = record.date;
        meta.append(date);
      }
      var body = document.createElement("div");
      var heading = document.createElement("h3");
      var link = document.createElement("a");
      link.href = destination(record, match.section);
      var title = /^(experience-|profile-map-evidence-)/.test(match.section.id) ? match.section.title : record.title;
      appendHighlighted(link, title, tokens);
      heading.append(link);
      body.append(heading);
      if (match.section.title && normalize(match.section.title) !== normalize(title)) {
        var section = document.createElement("p");
        section.className = "evidence-result__section";
        appendHighlighted(section, match.section.title, tokens);
        body.append(section);
      }
      var snippet = document.createElement("p");
      snippet.className = "evidence-result__snippet";
      appendHighlighted(snippet, snippetFor(match, tokens), tokens);
      body.append(snippet);
      var arrow = document.createElement("span");
      arrow.className = "evidence-result__arrow";
      arrow.setAttribute("aria-hidden", "true");
      link.append(arrow);
      item.append(meta, body);
      fragment.append(item);
    });
    results.append(fragment);

    empty.hidden = ranked.length > 0;
    if (!ranked.length) empty.textContent = tokens.length
      ? "Try fewer words, or search for a project name like ITVX."
      : "Enter at least two letters or numbers to search.";
    status.textContent = ranked.length + " published " + (ranked.length === 1 ? "match" : "matches") + " for “" + canonical + "”.";
    setPhase(ranked.length ? "results" : "empty", ranked.length);
    if (!options.scope) signalRouteMotion();
    if (options.reveal) revealResults();
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (event.submitter === retry) resultsTitle.focus({ preventScroll: true });
    render(input.value, { reveal: true });
  });

  function editSearch(event) {
    event.preventDefault();
    input.focus({ preventScroll: true });
    input.select();
    input.scrollIntoView({ block: "center" });
  }

  edit.addEventListener("click", editSearch);
  searchLink?.addEventListener("click", editSearch);
  input.addEventListener("input", function () {
    if (!input.value && new URLSearchParams(window.location.search).has("q")) render("");
  });
  filters.addEventListener("click", function (event) {
    var button = event.target.closest("button[data-scope]");
    if (!button || button.getAttribute("aria-pressed") === "true") return;
    render(new URLSearchParams(window.location.search).get("q"), {
      scope: button.dataset.scope, preserveInput: true
    });
  });

  document.querySelectorAll("[data-search-suggestion]").forEach(function (button) {
    button.addEventListener("click", function () {
      render(button.dataset.searchSuggestion || "", { reveal: true });
    });
  });

  window.addEventListener("popstate", function () {
    render(new URLSearchParams(window.location.search).get("q") || "", { history: false });
  });

  var initialQuery = (new URLSearchParams(window.location.search).get("q") || "").slice(0, 160);
  input.value = initialQuery;
  if (new URLSearchParams(window.location.search).get("focus") === "1") {
    input.focus();
  }

  function loadIndex() {
    if (loading || ready) return;
    loading = true;
    fetch(INDEX_URL, {
      credentials: "same-origin", cache: "no-cache", signal: window.AbortSignal?.timeout?.(8000)
    })
      .then(function (response) {
        if (!response.ok) throw new Error("Published index request failed.");
        return response.json();
      })
      .then(function (payload) {
        if (!payload || payload.version !== 1 || !Array.isArray(payload.documents)) {
          throw new Error("Published index format is invalid.");
        }
        documents = payload.documents.filter(function (record) {
          return record && /^\/(?![\\/])/.test(record.url) && Array.isArray(record.sections)
            && record.sections.length && record.sections.every(section => section && typeof section.text === "string");
        }).flatMap(separateProjects).map(prepare);
        if (!documents.length) throw new Error("Published index is empty.");
        loading = false;
        ready = true;
        var revealPendingResults = pendingReveal;
        pendingReveal = false;
        // Readiness may arrive while the visitor is editing their next query.
        render(pendingQuery || "", {
          history: false,
          preserveInput: true,
          reveal: revealPendingResults && input.value.trim() === pendingQuery
        });
      })
      .catch(function () {
        loading = false;
        ready = false;
        clearRouteMotion();
        results.replaceChildren();
        empty.hidden = false;
        empty.textContent = "Try again, or browse Portfolio, Logs, About or Résumé directly.";
        status.textContent = "Search index unavailable.";
        setPhase("error");
        if (pendingReveal && input.value.trim() === pendingQuery) revealResults();
      });
  }

  render(initialQuery, { history: false });
})();
