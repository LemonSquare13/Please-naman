/* ============================================
   public/js/folds.js
   Generic UI helpers (no dependencies):
     1. Collapsible ">" sections  (.fold > .fold-head + .fold-body)
        - open/closed state is remembered (also after closing/re-opening a window
          and after a page reload) for folds that have an id.
     2. Pencil-to-edit fields      (.edit-field with .pencil-btn[data-target])
     3. Inline show/hide password  (.pw-eye-inline[data-for])
   ============================================ */
(function () {
  'use strict';
  const KEY = 'lca_folds';

  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { return {}; } }
  function save(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (_) {} }

  function setOpen(fold, open, persist) {
    fold.classList.toggle('open', !!open);
    const head = fold.querySelector(':scope > .fold-head');
    if (head) head.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (persist && fold.id) { const o = load(); o[fold.id] = !!open; save(o); }
  }

  function restore() {
    const o = load();
    document.querySelectorAll('.fold[id]').forEach(f => { if (o[f.id]) setOpen(f, true, false); });
  }

  // ---- pencil edit helpers ----
  function setPencil(btn, editing) {
    btn.textContent = editing ? '✖' : '✏️';
    btn.setAttribute('aria-label', editing ? 'Cancel edit' : 'Edit');
    btn.title = editing ? 'Cancel' : 'Edit';
  }

  function resetField(inputId, value) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const field = input.closest('.edit-field');
    input.value = value || '';
    input.dataset.orig = value || '';
    input.readOnly = true;
    if (input.dataset.isPassword === '1' || input.type === 'text' && input.dataset.wasPassword === '1') {
      input.type = 'password';
    }
    if (field) {
      field.classList.remove('editing');
      const pb = field.querySelector('.pencil-btn');
      if (pb) setPencil(pb, false);
      const eye = field.querySelector('.pw-eye-inline');
      if (eye) eye.textContent = '👁';
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  document.addEventListener('click', function (e) {
    const head = e.target.closest && e.target.closest('.fold-head');
    if (head) {
      const fold = head.closest('.fold');
      if (fold) {
        setOpen(fold, !fold.classList.contains('open'), true);
        window.dispatchEvent(new CustomEvent('fold-toggle', { detail: fold }));
      }
      return;
    }

    const pencil = e.target.closest && e.target.closest('.pencil-btn');
    if (pencil) {
      const field = pencil.closest('.edit-field');
      const input = document.getElementById(pencil.dataset.target);
      if (!field || !input) return;
      const editing = !field.classList.contains('editing');
      field.classList.toggle('editing', editing);
      input.readOnly = !editing;
      setPencil(pencil, editing);
      if (editing) {
        setTimeout(() => input.focus(), 30);
      } else {
        // cancelled: put back the original value
        input.value = input.dataset.orig || '';
        if (input.type === 'text' && input.dataset.isPassword === '1') input.type = 'password';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }

    const eye = e.target.closest && e.target.closest('.pw-eye-inline');
    if (eye) {
      const input = document.getElementById(eye.dataset.for);
      if (!input) return;
      input.dataset.isPassword = '1';
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      eye.textContent = show ? '🙈' : '👁';
      eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    }
  });

  window.LCAFolds = { setOpen, restore, resetField };
  restore();
})();
