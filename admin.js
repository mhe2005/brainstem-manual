const STORAGE_KEY = "brainstem_catalog_draft_v1";
const GH_KEY = "brainstem_gh_prefs_v1";

let catalog = { categories: ["Uncategorized"], lessons: [] };
let activeFilterCategory = "";
let selectedIds = new Set();

const $ = (s) => document.querySelector(s);

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function slugifyFilename(title, indexNum) {
  const clean = title.trim().replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "");
  const prefix = String(indexNum).padStart(2, "0");
  return `${prefix}-${clean || "Lesson"}.docx`;
}

function titleFromFilename(name) {
  return name
    .replace(/\.[^.]+$/, "")
    .replace(/^\d+[-_\s]*/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function nextLessonId() {
  let max = 0;
  for (const l of catalog.lessons) {
    const m = String(l.id || "").match(/(\d+)/);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `lesson-${String(max + 1).padStart(2, "0")}`;
}

function persistDraft() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(catalog));
    $("#save-indicator").textContent = "Draft saved locally";
  } catch (e) {}
}

function syncCategories() {
  const set = new Set(["Uncategorized", ...(catalog.categories || [])]);
  for (const l of catalog.lessons) {
    if (l.category && l.category.trim()) set.add(l.category.trim());
    else l.category = "Uncategorized";
  }
  catalog.categories = [...set].sort((a, b) => {
    if (a === "Uncategorized") return 1;
    if (b === "Uncategorized") return -1;
    return a.localeCompare(b);
  });
}

async function load() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      catalog = JSON.parse(saved);
      $("#save-indicator").textContent = "Loaded saved local draft";
    } catch (e) {}
  } else {
    try {
      const r = await fetch("lessons.json");
      if (r.ok) catalog = await r.json();
    } catch (e) {
      console.info("Import lessons.json or use GitHub Pull to load existing lessons.");
    }
  }
  loadGhPrefs();
  draw();
}

function draw() {
  syncCategories();
  persistDraft();

  // Populate datalists & bulk select
  $("#categories").innerHTML = catalog.categories.map((c) => `<option value="${esc(c)}">`).join("");
  const subs = [...new Set(catalog.lessons.map((l) => l.subcategory).filter(Boolean))].sort();
  $("#subcategories").innerHTML = subs.map((s) => `<option value="${esc(s)}">`).join("");

  const bulkSel = $("#bulk-category");
  const prevBulk = bulkSel.value;
  bulkSel.innerHTML = catalog.categories.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  if (catalog.categories.includes(prevBulk)) bulkSel.value = prevBulk;

  // Category filter & management pills
  const counts = {};
  for (const c of catalog.categories) counts[c] = 0;
  for (const l of catalog.lessons) counts[l.category] = (counts[l.category] || 0) + 1;

  const pillsHtml = [
    `<button type="button" class="cat-pill ${activeFilterCategory === "" ? "active" : ""}" data-filter="">All (${catalog.lessons.length})</button>`,
    ...catalog.categories.map((c) => `
      <span class="cat-pill-group">
        <button type="button" class="cat-pill ${activeFilterCategory === c ? "active" : ""}" data-filter="${esc(c)}">
          ${esc(c)} <span class="pill-count">${counts[c] || 0}</span>
        </button>
        ${c !== "Uncategorized" ? `<button type="button" class="pill-rename" data-rename="${esc(c)}" title="Rename category">✎</button>` : ""}
      </span>
    `)
  ].join("");
  $("#category-pills").innerHTML = pillsHtml;

  $("#category-pills").querySelectorAll("[data-filter]").forEach((btn) => {
    btn.onclick = () => {
      activeFilterCategory = btn.dataset.filter;
      draw();
    };
  });

  $("#category-pills").querySelectorAll("[data-rename]").forEach((btn) => {
    btn.onclick = () => {
      const oldName = btn.dataset.rename;
      const newName = prompt(`Rename category "${oldName}" to:`, oldName);
      if (!newName || !newName.trim() || newName.trim() === oldName) return;
      const trimmed = newName.trim();
      catalog.lessons.forEach((l) => {
        if (l.category === oldName) l.category = trimmed;
      });
      catalog.categories = catalog.categories.map((c) => (c === oldName ? trimmed : c));
      if (activeFilterCategory === oldName) activeFilterCategory = trimmed;
      draw();
    };
  });

  // Filtered lessons list
  const q = $("#filter-search").value.trim().toLowerCase();
  const visible = catalog.lessons
    .map((lesson, index) => ({ lesson, index }))
    .filter(({ lesson }) => {
      if (activeFilterCategory && lesson.category !== activeFilterCategory) return false;
      if (!q) return true;
      return [lesson.title, lesson.category, lesson.subcategory, lesson.filename, lesson.description]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });

  $("#visible-count").textContent = visible.length;
  updateBulkBar();

  if (!visible.length) {
    $("#list").innerHTML = `<div class="small" style="padding:12px 0">No lessons match the current filter.</div>`;
    return;
  }

  const catOptions = (selected) =>
    catalog.categories
      .map((c) => `<option value="${esc(c)}" ${c === selected ? "selected" : ""}>${esc(c)}</option>`)
      .join("");

  $("#list").innerHTML = visible
    .map(
      ({ lesson, index }) => `
      <div class="lesson-row ${selectedIds.has(lesson.id) ? "selected" : ""}" data-id="${esc(lesson.id)}">
        <input type="checkbox" class="row-check" data-check="${esc(lesson.id)}" ${selectedIds.has(lesson.id) ? "checked" : ""}>
        <div class="row-main">
          <div class="row-title-line">
            <input class="inline-title" data-idx="${index}" value="${esc(lesson.title)}" aria-label="Lesson title">
            <span class="small mono">${esc(lesson.filename)}</span>
          </div>
          <div class="row-controls">
            <select class="inline-cat" data-idx="${index}" aria-label="Category">${catOptions(lesson.category)}</select>
            <input class="inline-sub" data-idx="${index}" list="subcategories" value="${esc(lesson.subcategory || "")}" placeholder="Subcategory…">
            <input class="inline-desc" data-idx="${index}" value="${esc(lesson.description || "")}" placeholder="Description…">
          </div>
        </div>
        <button class="btn secondary small-btn" data-remove="${index}" type="button" title="Remove lesson">✕</button>
      </div>`
    )
    .join("");

  // Bind inline edits
  $("#list").querySelectorAll(".row-check").forEach((cb) => {
    cb.onchange = () => {
      if (cb.checked) selectedIds.add(cb.dataset.check);
      else selectedIds.delete(cb.dataset.check);
      cb.closest(".lesson-row").classList.toggle("selected", cb.checked);
      updateBulkBar();
    };
  });

  $("#list").querySelectorAll(".inline-cat").forEach((sel) => {
    sel.onchange = () => {
      catalog.lessons[+sel.dataset.idx].category = sel.value;
      draw();
    };
  });

  $("#list").querySelectorAll(".inline-sub").forEach((inp) => {
    inp.onchange = () => {
      catalog.lessons[+inp.dataset.idx].subcategory = inp.value.trim();
      draw();
    };
  });

  $("#list").querySelectorAll(".inline-title").forEach((inp) => {
    inp.onchange = () => {
      const val = inp.value.trim();
      if (val) catalog.lessons[+inp.dataset.idx].title = val;
      persistDraft();
    };
  });

  $("#list").querySelectorAll(".inline-desc").forEach((inp) => {
    inp.onchange = () => {
      catalog.lessons[+inp.dataset.idx].description = inp.value.trim();
      persistDraft();
    };
  });

  $("#list").querySelectorAll("[data-remove]").forEach((btn) => {
    btn.onclick = () => {
      const idx = +btn.dataset.remove;
      selectedIds.delete(catalog.lessons[idx].id);
      catalog.lessons.splice(idx, 1);
      draw();
    };
  });
}

function updateBulkBar() {
  const count = selectedIds.size;
  $("#bulk-bar").hidden = count === 0;
  $("#selected-count").textContent = count;
}

// Add single lesson form
$("#title").addEventListener("input", () => {
  const fnInput = $("#filename");
  if (!fnInput.dataset.manual) {
    const t = $("#title").value.trim();
    fnInput.value = t ? slugifyFilename(t, catalog.lessons.length + 1) : "";
  }
});

$("#filename").addEventListener("input", () => {
  $("#filename").dataset.manual = $("#filename").value.trim() ? "1" : "";
});

$("#form").addEventListener("submit", (e) => {
  e.preventDefault();
  const rawFn = $("#filename").value.trim().replace(/^.*[\\/]/, "");
  const category = $("#category").value.trim() || "Uncategorized";
  catalog.lessons.push({
    id: nextLessonId(),
    title: $("#title").value.trim(),
    description: $("#description").value.trim(),
    category,
    subcategory: $("#subcategory").value.trim(),
    file: "documents/" + rawFn,
    filename: rawFn,
    published: true
  });
  $("#filename").dataset.manual = "";
  e.target.reset();
  $("#category").value = category;
  draw();
});

// Drag & drop .docx files to auto-fill or batch add
function handleFiles(fileList) {
  const files = [...fileList];
  if (!files.length) return;
  if (files.length === 1) {
    const f = files[0];
    $("#filename").value = f.name;
    $("#filename").dataset.manual = "1";
    if (!$("#title").value.trim()) {
      $("#title").value = titleFromFilename(f.name);
    }
    $("#title").focus();
    return;
  }
  const category = $("#category").value.trim() || "Uncategorized";
  const subcategory = $("#subcategory").value.trim();
  for (const f of files) {
    catalog.lessons.push({
      id: nextLessonId(),
      title: titleFromFilename(f.name),
      description: "",
      category,
      subcategory,
      file: "documents/" + f.name,
      filename: f.name,
      published: true
    });
  }
  draw();
  alert(`Added ${files.length} lessons under "${category}". Remember to place the .docx files in documents/.`);
}

const dz = $("#dropzone");
dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
dz.addEventListener("drop", (e) => {
  e.preventDefault();
  dz.classList.remove("dragover");
  handleFiles(e.dataTransfer.files);
});
$("#docfiles").onchange = (e) => handleFiles(e.target.files);

// Category & Bulk actions
$("#add-cat-btn").onclick = () => {
  const val = $("#new-cat-input").value.trim();
  if (!val) return;
  catalog.categories.push(val);
  $("#new-cat-input").value = "";
  activeFilterCategory = val;
  draw();
};

$("#auto-cat-btn").onclick = () => {
  const rules = [
    { cat: "Sensory Systems", rx: /eye|vision|visual|illusion|taste|smell|hearing|music|somatosensation|pain|proprioception|balance/i },
    { cat: "Dissections & Anatomy", rx: /dissection|sheep brain|cow eye|squid/i },
    { cat: "Cognitive & Behavior", rx: /memory|attention|multitask|emotion|stress|sleep|reward|dopamine|linguistics|word|philosophy|game theory|heroines/i },
    { cat: "Cellular & Genetics", rx: /genetics|membrane|disease|neurological/i },
    { cat: "Computing & Engineering", rx: /programming|circuit|backyard brains|reaction time|reflex|motor/i }
  ];
  let updated = 0;
  for (const l of catalog.lessons) {
    if (l.category && l.category !== "Uncategorized") continue;
    const match = rules.find((r) => r.rx.test(l.title));
    if (match) {
      l.category = match.cat;
      updated++;
    }
  }
  draw();
  alert(updated ? `Categorized ${updated} lessons automatically. Review or adjust any pills above.` : "No uncategorized lessons matched the auto-rules.");
};

$("#filter-search").oninput = draw;

$("#select-all").onchange = (e) => {
  const checks = $("#list").querySelectorAll(".row-check");
  checks.forEach((cb) => {
    cb.checked = e.target.checked;
    if (e.target.checked) selectedIds.add(cb.dataset.check);
    else selectedIds.delete(cb.dataset.check);
  });
  draw();
};

$("#bulk-apply").onclick = () => {
  const targetCat = $("#bulk-category").value;
  const targetSub = $("#bulk-subcategory").value.trim();
  catalog.lessons.forEach((l) => {
    if (selectedIds.has(l.id)) {
      if (targetCat) l.category = targetCat;
      if (targetSub) l.subcategory = targetSub;
    }
  });
  $("#bulk-subcategory").value = "";
  selectedIds.clear();
  $("#select-all").checked = false;
  draw();
};

$("#bulk-clear").onclick = () => {
  selectedIds.clear();
  $("#select-all").checked = false;
  draw();
};

// Import / Export / Reset
$("#export").onclick = () => {
  syncCategories();
  const blob = new Blob([JSON.stringify(catalog, null, 2) + "\n"], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "lessons.json";
  a.click();
  URL.revokeObjectURL(a.href);
};

$("#import").onclick = () => $("#importfile").click();
$("#importfile").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    catalog = JSON.parse(await f.text());
    selectedIds.clear();
    draw();
  } catch (err) {
    alert("That file is not valid lesson catalog JSON.");
  }
};

$("#reset-draft").onclick = async () => {
  if (!confirm("Discard local draft and reload lessons.json?")) return;
  localStorage.removeItem(STORAGE_KEY);
  selectedIds.clear();
  await load();
};

// Optional GitHub Contents API Sync
function loadGhPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(GH_KEY) || "{}");
    if (p.repo) $("#gh-repo").value = p.repo;
    if (p.branch) $("#gh-branch").value = p.branch;
    if (p.token) $("#gh-token").value = p.token;
  } catch (e) {}
}

function saveGhPrefs() {
  localStorage.setItem(GH_KEY, JSON.stringify({
    repo: $("#gh-repo").value.trim(),
    branch: $("#gh-branch").value.trim(),
    token: $("#gh-token").value.trim()
  }));
}

$("#gh-pull").onclick = async () => {
  const repo = $("#gh-repo").value.trim();
  const branch = $("#gh-branch").value.trim() || "main";
  const token = $("#gh-token").value.trim();
  saveGhPrefs();
  $("#gh-status").textContent = "Loading…";
  try {
    const headers = { Accept: "application/vnd.github+json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`https://api.github.com/repos/${repo}/contents/lessons.json?ref=${encodeURIComponent(branch)}`, { headers });
    if (!res.ok) throw new Error(`GitHub returned ${res.status}`);
    const data = await res.json();
    const decoded = decodeURIComponent(escape(atob(data.content.replace(/\n/g, ""))));
    catalog = JSON.parse(decoded);
    selectedIds.clear();
    draw();
    $("#gh-status").textContent = "Loaded latest lessons.json from GitHub.";
  } catch (err) {
    $("#gh-status").textContent = "Error: " + err.message;
  }
};

$("#gh-push").onclick = async () => {
  const repo = $("#gh-repo").value.trim();
  const branch = $("#gh-branch").value.trim() || "main";
  const token = $("#gh-token").value.trim();
  if (!token) {
    alert("Enter a GitHub Personal Access Token with Contents write access first.");
    return;
  }
  saveGhPrefs();
  syncCategories();
  $("#gh-status").textContent = "Committing…";
  try {
    const url = `https://api.github.com/repos/${repo}/contents/lessons.json`;
    const headers = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    };
    const metaRes = await fetch(`${url}?ref=${encodeURIComponent(branch)}`, { headers });
    const meta = metaRes.ok ? await metaRes.json() : {};
    const jsonStr = JSON.stringify(catalog, null, 2) + "\n";
    const content = btoa(unescape(encodeURIComponent(jsonStr)));

    const putRes = await fetch(url, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        message: "Update lessons.json via catalog editor",
        content,
        sha: meta.sha,
        branch
      })
    });
    if (!putRes.ok) throw new Error(`Commit failed (${putRes.status})`);
    $("#gh-status").textContent = "Committed to GitHub!";
  } catch (err) {
    $("#gh-status").textContent = "Error: " + err.message;
  }
};

load();
