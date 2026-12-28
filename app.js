const API_URL = 'https://esim-dashboard.esimloginpk.workers.dev/api/public/balance?esimId=';
const HISTORY_KEY = 'esimHistory';
const HISTORY_LIMIT = 10;
const TIMEOUT_MS = 15000;

// ----- Elements -----
const loader = document.getElementById('overlayLoader');
const popup = document.getElementById('popup');
const popupTitle = popup.querySelector('h2');
const popupText = popup.querySelector('p');
const mbsValue = document.getElementById('mbsValue');
const okButton = popup.querySelector('.glass-btn.primary');
const widgetButton = document.getElementById('widget');
const input = document.getElementById('esimInput');
const checkButton = document.querySelector('.card .glass-btn.primary');
const historyList = document.getElementById('historyList');
const historyClear = document.getElementById('historyClear');

// ----- Helpers -----
// Inline styles make show/hide work whatever style.css uses
function setVisible(element, visible) {
    element.classList.toggle('active', visible);
    element.classList.toggle('show', visible);
    Object.assign(element.style, {
        display: visible ? 'flex' : 'none',
        opacity: visible ? '1' : '0',
        visibility: visible ? 'visible' : 'hidden',
        pointerEvents: visible ? 'auto' : 'none'
    });
}

function escapeHTML(text) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(text).replace(/[&<>"']/g, (char) => entities[char]);
}

function formatDate(timestamp) {
    return new Date(timestamp).toLocaleString(undefined, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function showPopup(title, value, message) {
    popupTitle.textContent = title;
    mbsValue.textContent = value;
    popupText.textContent = message;
    setVisible(popup, true);
    okButton.focus();
}

// ----- History -----
function loadHistory() {
    try {
        const saved = JSON.parse(localStorage.getItem(HISTORY_KEY));
        return Array.isArray(saved) ? saved : [];
    } catch {
        return [];
    }
}

function saveHistory(history) {
    try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {
        // Storage is blocked or full; checking still works
    }
}

function addToHistory(esimId, mb) {
    const others = loadHistory().filter((item) => item.id !== esimId);
    const history = [{ id: esimId, mb, time: Date.now() }, ...others].slice(0, HISTORY_LIMIT);
    saveHistory(history);
    renderHistory(history);
}

function renderHistory(history = loadHistory()) {
    if (!history.length) {
        historyList.innerHTML = '<li class="history-empty">No checks yet</li>';
        return;
    }

    historyList.innerHTML = history.map((item) => `
        <li class="history-item" data-id="${escapeHTML(item.id)}" tabindex="0" role="button">
            <span class="history-id">${escapeHTML(item.id)}</span>
            <span class="history-mb">${escapeHTML(item.mb)} MB</span>
            <span class="history-date">${escapeHTML(formatDate(item.time))}</span>
        </li>
    `).join('');
}

// ----- Main -----
async function checkdata() {
    if (checkButton.disabled) return;

    const esimId = input.value.trim();
    if (!esimId) {
        showPopup('eSIM ID Required', '—', 'Please enter your eSIM ID.');
        return;
    }

    checkButton.disabled = true;
    setVisible(loader, true);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
        const response = await fetch(API_URL + encodeURIComponent(esimId), {
            signal: controller.signal,
            cache: 'no-store'
        });

        if (!response.ok) {
            throw new Error(response.status === 404
                ? 'eSIM ID not found. Please check it and try again.'
                : `Server error (${response.status}). Please try again later.`);
        }

        const data = await response.json();
        const raw = data?.value;

        if (raw === null || raw === undefined || raw === '' || !Number.isFinite(Number(raw))) {
            throw new Error('No balance found for this eSIM ID.');
        }

        const mb = Math.round(Number(raw));

        addToHistory(esimId, mb);
        showPopup(
            'Data Remaining',
            `${mb} MB`,
            mb > 0 ? 'Your eSIM package is active and ready to use.' : 'You have no data remaining.'
        );
    } catch (error) {
        let message = error.message;
        if (error.name === 'AbortError') message = 'The request timed out. Please try again.';
        else if (error instanceof TypeError) message = 'Could not connect. Check your internet and try again.';
        else if (error instanceof SyntaxError) message = 'The server sent an invalid response.';

        showPopup('Check Failed', '—', message);
    } finally {
        clearTimeout(timer);
        setVisible(loader, false);
        checkButton.disabled = false;
    }
}

// ----- Install button -----
let installPrompt = null;

window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
});

async function installWidget() {
    if (installPrompt) {
        installPrompt.prompt();
        await installPrompt.userChoice;
        installPrompt = null;
        return;
    }

    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    popupText.textContent = isIOS
        ? 'In Safari, tap Share, then "Add to Home Screen".'
        : 'Open your browser menu and choose "Install app" or "Add to Home screen".';
}

// ----- Events -----
checkButton.addEventListener('click', checkdata);

input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') checkdata();
});

okButton.addEventListener('click', () => setVisible(popup, false));

popup.addEventListener('click', (event) => {
    if (event.target === popup) setVisible(popup, false);
});

widgetButton.addEventListener('click', installWidget);

historyClear.addEventListener('click', () => {
    saveHistory([]);
    renderHistory([]);
});

// Tap a past check to run it again
function recheck(event) {
    const item = event.target.closest('.history-item');
    if (!item) return;
    input.value = item.dataset.id;
    checkdata();
}

historyList.addEventListener('click', recheck);
historyList.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') recheck(event);
});

// ----- Start -----
setVisible(loader, false);
setVisible(popup, false);
renderHistory();
