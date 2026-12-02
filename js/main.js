/**
 * main.js — Core Site Logic (Refactored)
 */

document.addEventListener("DOMContentLoaded", () => {
    // 1. Initialize Auth Logic
    if (typeof Components !== 'undefined' && Components.initAuthLogic) {
        Components.initAuthLogic();
    }

    // 2. Feedback Modal Logic
    const feedbackBtn = document.getElementById("feedbackBtn");
    const modal = document.getElementById("feedbackModal");
    const closeBtn = document.getElementById("closeModal");
    const form = document.getElementById("feedbackForm");
    const trashMsg = document.getElementById("trashMessage");

    if (feedbackBtn && modal && closeBtn && form) {
        feedbackBtn.addEventListener("click", () => { modal.style.display = "block"; });

        const resetModal = () => {
            modal.style.display = "none";
            setTimeout(() => {
                form.style.display = "block";
                trashMsg.style.display = "none";
                form.reset();
            }, 300);
        };

        closeBtn.addEventListener("click", resetModal);
        window.addEventListener("click", (e) => { if (e.target === modal) resetModal(); });
        form.addEventListener("submit", (e) => {
            e.preventDefault();
            form.style.display = "none";
            trashMsg.style.display = "block";
        });
    }

    // 3. Auth Page Logic
    const tabSignin = document.getElementById('tab-signin');
    const tabSignup = document.getElementById('tab-signup');
    const formSignin = document.getElementById('form-signin');
    const formSignup = document.getElementById('form-signup');

    if (tabSignin && tabSignup && formSignin && formSignup) {
        const redirectToHome = () => { window.location.href = '/'; };

        tabSignin.addEventListener('click', () => {
            tabSignin.classList.add('active');
            tabSignup.classList.remove('active');
            formSignin.style.display = 'block';
            formSignup.style.display = 'none';
        });

        tabSignup.addEventListener('click', () => {
            tabSignup.classList.add('active');
            tabSignin.classList.remove('active');
            formSignup.style.display = 'block';
            formSignin.style.display = 'none';
        });

        formSignin.addEventListener('submit', (e) => {
            e.preventDefault();
            const username = formSignin.querySelector('input[type="text"]').value;
            localStorage.setItem('arch_user', username);
            redirectToHome();
        });

        formSignup.addEventListener('submit', (e) => {
            e.preventDefault();
            const newUsername = formSignup.querySelector('input[type="text"]').value;
            localStorage.setItem('arch_user', newUsername);
            redirectToHome();
        });
    }

    // 4. Code Block Copy Buttons
    const codeBlocks = document.querySelectorAll("pre");

    codeBlocks.forEach((pre) => {
        let wrapper = pre.parentElement;

        if (!wrapper || !wrapper.classList.contains("code-wrapper")) {
            wrapper = document.createElement("div");
            wrapper.className = "code-wrapper";
            pre.parentNode.insertBefore(wrapper, pre);
            wrapper.appendChild(pre);
        }

        if (!wrapper.querySelector('.copy-btn')) {
            const copyBtn = document.createElement("button");
            copyBtn.className = "copy-btn";
            copyBtn.innerText = "Copy";
            wrapper.appendChild(copyBtn);

            copyBtn.addEventListener("click", async () => {
                const codeText = pre.innerText;
                try {
                    await navigator.clipboard.writeText(codeText);
                    copyBtn.innerText = "Copied!";
                    copyBtn.style.backgroundColor = "var(--green, #a6e3a1)";
                    copyBtn.style.color = "var(--crust, #11111b)";

                    setTimeout(() => {
                        copyBtn.innerText = "Copy";
                        copyBtn.style.backgroundColor = "";
                        copyBtn.style.color = "";
                    }, 2000);
                } catch (err) {
                    console.error("Failed to copy!", err);
                }
            });
        }
    });

    // 5. Scroll Reveal Animations
    const revealElements = document.querySelectorAll('.scroll-reveal');
    if (revealElements.length > 0) {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('visible');
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.1 });

        revealElements.forEach(el => observer.observe(el));
    }

    // ==========================================
    // 6. Light field
    // One pointer drives every card in a grid.
    // Each card receives its own local --mx/--my, so
    // the glow on its edge reads as one light moving
    // across the whole grid, not as separate hovers.
    // ==========================================
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lightGrids = Array.from(document.querySelectorAll('.projects-grid, .media-grid'));

    // Ambient pool of light that trails the pointer behind the page
    if (finePointer) {
        const ambient = document.createElement('div');
        ambient.className = 'ambient-glow';
        ambient.setAttribute('aria-hidden', 'true');
        document.body.prepend(ambient);

        const AMBIENT_EASE = reducedMotion ? 1 : 0.09;
        let aTarget = { x: 0, y: 0 };
        let aCurrent = { x: 0, y: 0 };
        let aFrame = 0;

        const aTick = () => {
            aFrame = 0;
            aCurrent.x += (aTarget.x - aCurrent.x) * AMBIENT_EASE;
            aCurrent.y += (aTarget.y - aCurrent.y) * AMBIENT_EASE;
            const done = Math.abs(aTarget.x - aCurrent.x) < 0.3 && Math.abs(aTarget.y - aCurrent.y) < 0.3;
            if (done) aCurrent = { ...aTarget };
            ambient.style.transform = `translate3d(${aCurrent.x}px, ${aCurrent.y}px, 0)`;
            if (!done) aFrame = requestAnimationFrame(aTick);
        };

        document.addEventListener('pointermove', (e) => {
            if (e.pointerType === 'touch') return;
            aTarget = { x: e.clientX, y: e.clientY };
            if (!ambient.classList.contains('is-on')) {
                aCurrent = { ...aTarget };
                ambient.classList.add('is-on');
            }
            if (!aFrame) aFrame = requestAnimationFrame(aTick);
        }, { passive: true });

        document.documentElement.addEventListener('pointerleave', () => ambient.classList.remove('is-on'));
    }

    if (finePointer && lightGrids.length) {
        const REACH = 180;                       // px around a grid where the light stays on
        const HALO = 280;                        // px over which a card's halo fades in
        const EASE = reducedMotion ? 1 : 0.2;    // 1 = no trailing
        const fields = lightGrids.map((el) => {
            el.classList.add('light-grid');
            return { el, cards: Array.from(el.children), active: false };
        });

        let hasPointer = false;
        let target = { x: 0, y: 0 };
        let current = { x: 0, y: 0 };
        let frame = 0;

        const paint = () => {
            // Read every rect first, then write, to avoid layout thrash
            const reads = fields.map((f) => ({
                f,
                rect: f.el.getBoundingClientRect(),
                cards: f.cards.map((c) => c.getBoundingClientRect())
            }));

            reads.forEach(({ f, rect, cards }) => {
                const near = hasPointer &&
                    current.x > rect.left - REACH && current.x < rect.right + REACH &&
                    current.y > rect.top - REACH && current.y < rect.bottom + REACH;

                if (near !== f.active) {
                    f.active = near;
                    f.el.classList.toggle('is-active', near);
                    if (!near) f.cards.forEach((card) => card.style.setProperty('--near', '0'));
                }
                if (!near) return;

                f.el.style.setProperty('--gx', `${(current.x - rect.left).toFixed(1)}px`);
                f.el.style.setProperty('--gy', `${(current.y - rect.top).toFixed(1)}px`);

                f.cards.forEach((card, i) => {
                    const r = cards[i];
                    card.style.setProperty('--mx', `${(current.x - r.left).toFixed(1)}px`);
                    card.style.setProperty('--my', `${(current.y - r.top).toFixed(1)}px`);

                    // 1 when the pointer is on the card, fading to 0 at HALO px away
                    const dx = Math.max(r.left - current.x, 0, current.x - r.right);
                    const dy = Math.max(r.top - current.y, 0, current.y - r.bottom);
                    const near = Math.max(0, 1 - Math.hypot(dx, dy) / HALO);
                    card.style.setProperty('--near', (near * near).toFixed(3));
                });
            });
        };

        const tick = () => {
            frame = 0;
            current.x += (target.x - current.x) * EASE;
            current.y += (target.y - current.y) * EASE;
            const settled = Math.abs(target.x - current.x) < 0.2 && Math.abs(target.y - current.y) < 0.2;
            if (settled) current = { ...target };
            paint();
            if (!settled) frame = requestAnimationFrame(tick);
        };

        const schedule = () => { if (!frame) frame = requestAnimationFrame(tick); };

        document.addEventListener('pointermove', (e) => {
            if (e.pointerType === 'touch') return;
            target = { x: e.clientX, y: e.clientY };
            if (!hasPointer) { hasPointer = true; current = { ...target }; }
            schedule();
        }, { passive: true });

        document.documentElement.addEventListener('pointerleave', () => {
            hasPointer = false;
            schedule();
        });

        // A still pointer over moving content still needs fresh coordinates
        window.addEventListener('scroll', schedule, { passive: true });
        window.addEventListener('resize', schedule);
    }

    // ==========================================
    // 6b. Hero: portrait toggle + aurora lifecycle
    // ==========================================
    const heroVisual = document.querySelector('.hero-visual');
    const portraitBtn = document.querySelector('.hero-profile-btn');

    if (heroVisual && portraitBtn) {
        portraitBtn.addEventListener('click', () => {
            const mono = heroVisual.classList.toggle('is-mono');
            portraitBtn.setAttribute('aria-pressed', String(mono));

            // Restart the one-shot ring so rapid clicks all get feedback
            portraitBtn.classList.remove('ping');
            void portraitBtn.offsetWidth;
            portraitBtn.classList.add('ping');
        });
        portraitBtn.addEventListener('animationend', (e) => {
            if (e.target === portraitBtn) portraitBtn.classList.remove('ping');
        });
    }

    // Pause the aurora when it is scrolled out of view or the tab is hidden
    const aurora = document.querySelector('.hero-aurora');
    if (aurora && 'IntersectionObserver' in window) {
        let onScreen = true;
        const sync = () => aurora.classList.toggle('is-paused', !onScreen || document.hidden);
        new IntersectionObserver((entries) => {
            onScreen = entries[0].isIntersecting;
            sync();
        }, { threshold: 0 }).observe(heroVisual);
        document.addEventListener('visibilitychange', sync);
    }

    // ==========================================
    // 7. RippleButton Effect (C++ Replica)
    // ==========================================
    const applyRipple = () => {
        const rippleButtons = document.querySelectorAll('.cta-btn, .btn, .submit-btn, .btn-link, .pagination a');
        rippleButtons.forEach(btn => {
            if(btn.dataset.rippleLoaded) return;
            btn.dataset.rippleLoaded = "true";

            btn.addEventListener('mousedown', function(e) {
                const ripple = document.createElement('span');
                ripple.classList.add('ripple-effect');
                this.appendChild(ripple);

                const rect = this.getBoundingClientRect();
                const x = e.clientX - rect.left;
                const y = e.clientY - rect.top;

                ripple.style.left = `${x}px`;
                ripple.style.top = `${y}px`;

                const size = Math.max(rect.width, rect.height) * 1.5;
                ripple.style.width = `${size}px`;
                ripple.style.height = `${size}px`;

                setTimeout(() => {
                    ripple.remove();
                }, 500);
            });
        });
    };
    
    applyRipple();
    setTimeout(applyRipple, 1000);
});