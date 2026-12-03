// claude-things documentation site: main JavaScript (vanilla, self-contained)

const MOBILE_BREAKPOINT = 900;

function isMobile() {
    return window.innerWidth <= MOBILE_BREAKPOINT;
}

// ==================== Copy to clipboard ====================

function fallbackCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
        ok = document.execCommand('copy');
    } catch (err) {
        ok = false;
    }
    document.body.removeChild(area);
    return ok;
}

async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (err) {
            return fallbackCopy(text);
        }
    }
    return fallbackCopy(text);
}

function initCopyButtons() {
    document.querySelectorAll('.code-block').forEach(function(block) {
        const copyBtn = block.querySelector('.copy-btn');
        const codeContent = block.querySelector('.code-content');
        if (!copyBtn || !codeContent) return;

        copyBtn.addEventListener('click', async function() {
            const ok = await copyText(codeContent.textContent.trim());
            copyBtn.textContent = ok ? 'Copied!' : 'Copy failed';
            copyBtn.classList.toggle('copied', ok);

            setTimeout(function() {
                copyBtn.textContent = 'Copy';
                copyBtn.classList.remove('copied');
            }, 2000);
        });
    });
}

// ==================== Sidebar toggle ====================

function initSidebar() {
    const toggle = document.querySelector('.sidebar-toggle');
    const sidebar = document.querySelector('.sidebar');
    const main = document.querySelector('.main-content');
    const backdrop = document.querySelector('.sidebar-backdrop');
    if (!toggle || !sidebar || !main) return;

    function openMobile() {
        sidebar.classList.add('open');
        if (backdrop) backdrop.classList.add('visible');
        toggle.setAttribute('aria-expanded', 'true');
    }

    function closeMobile() {
        sidebar.classList.remove('open');
        if (backdrop) backdrop.classList.remove('visible');
        toggle.setAttribute('aria-expanded', 'false');
    }

    toggle.setAttribute('aria-expanded', isMobile() ? 'false' : 'true');

    toggle.addEventListener('click', function() {
        if (isMobile()) {
            if (sidebar.classList.contains('open')) {
                closeMobile();
            } else {
                openMobile();
            }
            return;
        }
        const collapsed = sidebar.classList.toggle('collapsed');
        main.classList.toggle('expanded', collapsed);
        toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    });

    if (backdrop) {
        backdrop.addEventListener('click', closeMobile);
    }

    sidebar.addEventListener('click', function(e) {
        if (isMobile() && e.target.closest('a')) closeMobile();
    });

    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && isMobile() && sidebar.classList.contains('open')) {
            closeMobile();
        }
    });

    window.addEventListener('resize', function() {
        if (!isMobile()) closeMobile();
    });
}

// ==================== Sidebar groups that fold ====================

const NAV_GROUP_KEY = 'claude-things:nav-group:';

// Browser storage can be missing or blocked (a private window, cleared site data): the group then
// starts unfolded on every page, which is also what a first visit gets.
function readNavGroupFolded(name) {
    try {
        return window.localStorage.getItem(NAV_GROUP_KEY + name) === 'folded';
    } catch (err) {
        return false;
    }
}

function writeNavGroupFolded(name, isFolded) {
    try {
        if (isFolded) {
            window.localStorage.setItem(NAV_GROUP_KEY + name, 'folded');
        } else {
            window.localStorage.removeItem(NAV_GROUP_KEY + name);
        }
    } catch (err) {
        return;
    }
}

function initNavGroups() {
    document.querySelectorAll('.nav-group').forEach(function(group) {
        const toggle = group.querySelector('.nav-group-toggle');
        const name = group.dataset.navGroup;
        if (!toggle || !name) return;

        function setFolded(isFolded) {
            group.classList.toggle('collapsed', isFolded);
            toggle.setAttribute('aria-expanded', String(!isFolded));
        }

        // The choice carries from page to page, so it is applied before the first paint, without the fold animation.
        if (readNavGroupFolded(name)) {
            group.classList.add('no-transition');
            setFolded(true);
            void group.offsetHeight;
            group.classList.remove('no-transition');
        }

        toggle.addEventListener('click', function() {
            const isFolded = !group.classList.contains('collapsed');
            setFolded(isFolded);
            writeNavGroupFolded(name, isFolded);
        });
    });
}

// ==================== Scroll to top ====================

function initScrollTop() {
    const button = document.querySelector('.scroll-top');
    if (!button) return;

    window.addEventListener('scroll', function() {
        button.classList.toggle('visible', window.scrollY > 300);
    }, { passive: true });

    button.addEventListener('click', function() {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });
}

// ==================== Smooth scroll for in-page anchors ====================

function initAnchors() {
    document.querySelectorAll('a[href^="#"]').forEach(function(anchor) {
        anchor.addEventListener('click', function(e) {
            const href = anchor.getAttribute('href');
            if (!href || href === '#') return;
            const target = document.querySelector(href);
            if (target) {
                e.preventDefault();
                target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                history.replaceState(null, '', href);
            }
        });
    });
}

// ==================== Scrollable tables are keyboard reachable ====================

function initTableWrappers() {
    document.querySelectorAll('.table-wrapper').forEach(function(wrapper) {
        wrapper.setAttribute('tabindex', '0');
        wrapper.setAttribute('role', 'region');
        if (!wrapper.getAttribute('aria-label')) {
            wrapper.setAttribute('aria-label', 'Table, scrolls sideways on narrow screens');
        }
    });
}

// ==================== Screenshot lightbox ====================

function initLightbox() {
    const shots = document.querySelectorAll('figure.shot img');
    if (!shots.length) return;

    const overlay = document.createElement('div');
    overlay.className = 'lightbox';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Screenshot, enlarged');

    const big = document.createElement('img');
    big.alt = '';

    const hint = document.createElement('div');
    hint.className = 'lightbox-hint';
    hint.textContent = 'Click or press Esc to close';

    overlay.appendChild(big);
    overlay.appendChild(hint);
    document.body.appendChild(overlay);

    let lastFocus = null;

    function open(img) {
        lastFocus = document.activeElement;
        big.src = img.currentSrc || img.src;
        big.alt = img.alt;
        overlay.setAttribute('aria-label', img.alt || 'Screenshot, enlarged');
        overlay.classList.add('open');
        overlay.tabIndex = -1;
        overlay.focus();
    }

    function close() {
        overlay.classList.remove('open');
        if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    }

    shots.forEach(function(img) {
        img.setAttribute('tabindex', '0');
        img.setAttribute('role', 'button');
        img.addEventListener('click', function() { open(img); });
        img.addEventListener('keydown', function(e) {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                open(img);
            }
        });
    });

    overlay.addEventListener('click', close);

    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && overlay.classList.contains('open')) close();
    });
}

// ==================== Mod grid: filter by goal, play a demo on hover ====================

function initModGrid() {
    const grid = document.querySelector('.mod-grid');
    if (!grid) return;

    const cards = Array.from(grid.querySelectorAll('.mod-card'));
    const buttons = Array.from(document.querySelectorAll('.mod-filter-btn'));

    buttons.forEach(function(button) {
        button.addEventListener('click', function() {
            const filter = button.dataset.filter;
            buttons.forEach(function(other) {
                const isOn = other === button;
                other.classList.toggle('active', isOn);
                other.setAttribute('aria-pressed', String(isOn));
            });
            cards.forEach(function(card) {
                const tags = (card.dataset.tags || '').split(' ');
                card.hidden = filter !== 'all' && !tags.includes(filter);
            });
        });
    });

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    cards.forEach(function(card) {
        const demo = card.dataset.demo;
        const thumb = card.querySelector('.mod-card-thumb');
        const img = thumb ? thumb.querySelector('img') : null;
        if (!demo || !img) return;

        const still = img.getAttribute('src');
        let preloaded = null;
        let isWanted = false;

        function show() {
            if (!isWanted) return;
            img.src = demo;
            thumb.classList.add('playing');
        }

        function play() {
            isWanted = true;
            if (!preloaded) {
                preloaded = new Image();
                preloaded.addEventListener('load', show);
                preloaded.src = demo;
            } else if (preloaded.complete) {
                show();
            }
        }

        function stop() {
            isWanted = false;
            img.src = still;
            thumb.classList.remove('playing');
        }

        card.addEventListener('mouseenter', play);
        card.addEventListener('focus', play);
        card.addEventListener('mouseleave', stop);
        card.addEventListener('blur', stop);
    });
}

document.addEventListener('DOMContentLoaded', function() {
    initCopyButtons();
    initSidebar();
    initNavGroups();
    initScrollTop();
    initAnchors();
    initTableWrappers();
    initLightbox();
    initModGrid();
});
