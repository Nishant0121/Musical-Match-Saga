import { openModal, closeModal } from '../src/modal.js';

function createModalFixture() {
  document.body.innerHTML = `
    <button id="opener">Open</button>
    <button id="fallback">Fallback</button>
    <div id="testModal" class="modal hidden" role="dialog" aria-modal="true">
      <div class="modal-content">
        <button id="firstBtn">First</button>
        <button id="secondBtn">Second</button>
      </div>
    </div>
  `;
  return {
    opener: document.getElementById('opener'),
    fallback: document.getElementById('fallback'),
    modal: document.getElementById('testModal'),
    firstBtn: document.getElementById('firstBtn'),
    secondBtn: document.getElementById('secondBtn')
  };
}

describe('shared modal helper (#105)', () => {
  test('opens a modal, moves focus to initialFocus (or first focusable), and restores focus on close', () => {
    const { opener, modal, firstBtn, secondBtn } = createModalFixture();
    opener.focus();

    openModal(modal);
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(document.activeElement).toBe(firstBtn);

    closeModal(modal);
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(document.activeElement).toBe(opener);

    openModal(modal, { initialFocus: secondBtn });
    expect(document.activeElement).toBe(secondBtn);

    closeModal(modal);
    expect(document.activeElement).toBe(opener);
  });

  test('closes on Escape and overlay clicks for dismissable modals and invokes onClose once', () => {
    const { opener, modal, firstBtn } = createModalFixture();
    const onClose = jest.fn();
    opener.focus();

    openModal(modal, { onClose });
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(opener);

    openModal(modal, { onClose });
    // Clicking inside modal content must NOT dismiss it.
    firstBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Clicking the overlay itself closes it.
    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(opener);
  });

  test('ignores Escape and overlay clicks when dismissable is false', () => {
    const { modal } = createModalFixture();
    const onClose = jest.fn();

    openModal(modal, { dismissable: false, onClose });
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(modal.classList.contains('hidden')).toBe(false);
    expect(onClose).not.toHaveBeenCalled();

    closeModal(modal);
    expect(modal.classList.contains('hidden')).toBe(true);
  });

  test('supports explicit returnFocus and skips restoring focus when closing a hidden modal', () => {
    const { opener, fallback, modal } = createModalFixture();
    opener.focus();

    openModal(modal, { returnFocus: fallback });
    closeModal(modal);
    expect(document.activeElement).toBe(fallback);

    // Calling closeModal on an already-hidden modal must not steal focus.
    opener.focus();
    closeModal(modal, { returnFocus: fallback });
    expect(document.activeElement).toBe(opener);
  });

  test('cleans up listeners on close so repeated opens do not stack callbacks', () => {
    const { modal } = createModalFixture();
    const onClose = jest.fn();

    openModal(modal, { onClose });
    closeModal(modal); // closed externally, e.g. via showMenu()
    openModal(modal, { onClose });
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('does not throw when the remembered opener is removed from the DOM', () => {
    const { opener, modal } = createModalFixture();
    opener.focus();
    openModal(modal);
    opener.remove();

    expect(() => closeModal(modal)).not.toThrow();
    expect(modal.classList.contains('hidden')).toBe(true);
  });
});
