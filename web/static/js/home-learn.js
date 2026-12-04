/* Shows the learner's progress on the main page's Learn section.
   The module list is plain HTML and works on its own: if progress.js did not
   load, or anything here goes wrong, the links stay and the progress panel
   simply stays hidden. Independent of GSAP and app.js on purpose. */
(function () {
  "use strict";

  function render() {
    const panel = document.getElementById("learn-progress");
    const links = Array.from(document.querySelectorAll(".module[data-module]"));
    const store = window.LearnProgress;
    if (!panel || !links.length || !store) return;
    try {
      const ids = links.map((a) => a.dataset.module);
      const state = store.load();
      const summary = store.summary(ids);
      const entryOf = (id) => (Object.prototype.hasOwnProperty.call(state.lessons, id) ? state.lessons[id] : null);
      const isDone = (id) => Boolean(entryOf(id)) && store.isDone(entryOf(id));
      let started = false;
      links.forEach((link) => {
        const id = link.dataset.module;
        const entry = entryOf(id);
        const status = isDone(id) ? "Done" : entry && (entry.visited || entry.lab) ? "In progress" : "Not started";
        if (status !== "Not started") started = true;
        link.dataset.status = status === "Done" ? "done" : status === "In progress" ? "active" : "new";
        const label = link.querySelector(".module__status");
        label.textContent = status;
        label.hidden = false;
      });

      // Resume the module opened last unless it is already finished.
      const last = ids.includes(state.last) && !isDone(state.last) ? state.last : null;
      const target = last || summary.next;
      const link = links.find((a) => a.dataset.module === target);
      const resume = document.getElementById("learn-continue");
      resume.setAttribute("href", link ? link.getAttribute("href") : "learn.html");
      resume.textContent = !link ? "Review your learning" : started ? "Continue learning" : "Start learning";
      document.getElementById("learn-count").textContent = `${summary.done} of ${summary.total} modules done`;
      document.getElementById("learn-next").textContent = link
        ? `${started ? "Next up" : "First up"}: ${link.querySelector(".module__title").textContent}`
        : "Every module is complete.";
      const bar = document.getElementById("learn-bar");
      bar.setAttribute("aria-valuenow", String(summary.percent));
      bar.firstElementChild.style.width = `${summary.percent}%`;
      panel.hidden = false;
    } catch (err) {
      panel.hidden = true;
      console.warn("Learning progress is unavailable:", err);
    }
  }

  render();
  // Coming back from the learn page (including the back/forward cache) or another tab.
  window.addEventListener("pageshow", render);
  window.addEventListener("storage", render);
})();
