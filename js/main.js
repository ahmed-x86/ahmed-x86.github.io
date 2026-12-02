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
    // 6. Lighting system
    // A single light layer sits below all content,
    // so light never lands on a card surface.
    // ==========================================
    const lightField = document.createElement('div');
    lightField.className = 'light-field';
    lightField.setAttribute('aria-hidden', 'true');
    lightField.innerHTML = `
        <div class="ambient-glow"></div>
        <div class="lamp">
            <div class="lamp__spill"></div>
            <div class="lamp__wash"></div>
            <div class="lamp__beam"></div>
            <div class="lamp__core"></div>
        </div>`;
    document.body.prepend(lightField);

    const ambient = lightField.querySelector('.ambient-glow');
    const lamp = lightField.querySelector('.lamp');
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (finePointer && !reducedMotion) {
        // Move the page glow with the pointer on the compositor
        let ambientFrame = 0;
        let ambientPoint = null;

        document.addEventListener('pointermove', (e) => {
            if (e.pointerType === 'touch') return;
            ambientPoint = { x: e.clientX, y: e.clientY };
            if (!ambientFrame) {
                ambientFrame = requestAnimationFrame(() => {
                    ambientFrame = 0;
                    ambient.style.transform =
                        `translate3d(${ambientPoint.x - 500}px, ${ambientPoint.y - 500}px, 0)`;
                });
            }
        }, { passive: true });

        const cards = document.querySelectorAll('.project-card-enhanced');
        const EASE = 0.38;
        let activeCard = null;
        let pointer = { x: 0, y: 0 };
        let target = { x: 0, y: 0, angle: 0 };
        let current = { x: 0, y: 0, angle: 0 };
        let animating = false;

        // Nearest border point and the outward normal of that edge
        const measure = (card) => {
            const rect = card.getBoundingClientRect();
            if (!rect.width || !rect.height) return false;

            const x = Math.min(Math.max(pointer.x - rect.left, 0), rect.width);
            const y = Math.min(Math.max(pointer.y - rect.top, 0), rect.height);

            const source = [
                { d: x, px: 0, py: y, angle: 180 },
                { d: rect.width - x, px: rect.width, py: y, angle: 0 },
                { d: y, px: x, py: 0, angle: -90 },
                { d: rect.height - y, px: x, py: rect.height, angle: 90 }
            ].sort((a, b) => a.d - b.d)[0];

            // The beam leaves perpendicular to the edge it sits on
            card.style.setProperty('--edge-x', `${source.px}px`);
            card.style.setProperty('--edge-y', `${source.py}px`);

            // Lamp is fixed-positioned, so use viewport coordinates
            target = { x: rect.left + source.px, y: rect.top + source.py, angle: source.angle };
            return true;
        };

        const paint = () => {
            lamp.style.transform = `translate3d(${current.x}px, ${current.y}px, 0)`;
            lamp.style.setProperty('--beam-angle', `${current.angle}deg`);
        };

        const settle = () => {
            current = { ...target };
            paint();
        };

        const animate = () => {
            if (!activeCard) { animating = false; return; }
            if (!measure(activeCard)) { animating = false; return; }

            const dx = target.x - current.x;
            const dy = target.y - current.y;
            const da = ((target.angle - current.angle + 540) % 360) - 180;

            current.x += dx * EASE;
            current.y += dy * EASE;
            current.angle += da * EASE;
            paint();

            if (Math.abs(dx) < 0.1 && Math.abs(dy) < 0.1 && Math.abs(da) < 0.1) {
                settle();
                animating = false;
                return;
            }
            requestAnimationFrame(animate);
        };

        const followLight = () => {
            if (activeCard && !animating) {
                animating = true;
                requestAnimationFrame(animate);
            }
        };

        const lightUp = (card, event) => {
            if (activeCard && activeCard !== card) {
                activeCard.classList.remove('is-lit');
            }
            activeCard = card;
            pointer = { x: event.clientX, y: event.clientY };
            card.classList.add('is-lit');
            lightField.classList.add('is-lit');
            if (measure(card)) settle();
        };

        const lightDown = (card) => {
            card.classList.remove('is-lit');
            if (activeCard === card) {
                activeCard = null;
                lightField.classList.remove('is-lit');
            }
        };

        cards.forEach((card) => {
            card.addEventListener('pointerenter', (e) => {
                if (e.pointerType === 'touch') return;
                lightUp(card, e);
            });

            card.addEventListener('pointermove', (e) => {
                if (e.pointerType === 'touch' || activeCard !== card) return;
                pointer = { x: e.clientX, y: e.clientY };
                followLight();
            });

            card.addEventListener('pointerleave', () => lightDown(card));
        });

        // Keep the lamp attached to the card through scroll and resize
        const follow = () => {
            if (!activeCard) return;
            const rect = activeCard.getBoundingClientRect();
            const inside = pointer.x >= rect.left && pointer.x <= rect.right &&
                           pointer.y >= rect.top && pointer.y <= rect.bottom;
            if (inside) {
                followLight();
            } else {
                lightDown(activeCard);
            }
        };

        window.addEventListener('scroll', follow, { passive: true });
        window.addEventListener('resize', follow);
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