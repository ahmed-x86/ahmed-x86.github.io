/**
 * wiki.js — Dynamic GitHub-backed Wiki Loader & Markdown Renderer
 * Fetches Markdown files from https://github.com/ahmed-x86/tux_store/tree/main/DOCS
 * via the GitHub API, loads all documents in the background, and renders them
 * natively using the site's HTML/CSS conventions.
 */
(function () {
    'use strict';

    const OWNER = 'ahmed-x86';
    const REPO = 'tux_store';
    const BRANCH = 'main';
    const DOCS_PATH = 'DOCS';
    const API_DIR_URL = `https://api.github.com/repos/${OWNER}/${REPO}/contents/${DOCS_PATH}?ref=${BRANCH}`;
    const GITHUB_TREE_URL = `https://github.com/${OWNER}/${REPO}/tree/${BRANCH}/${DOCS_PATH}`;
    const GITHUB_BLOB_BASE = `https://github.com/${OWNER}/${REPO}/blob/${BRANCH}/${DOCS_PATH}/`;
    const GITHUB_RAW_BASE = `https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}/${DOCS_PATH}/`;

    const CACHE_DIR_KEY = 'tux_wiki_dir_v1';
    const CACHE_FILES_KEY = 'tux_wiki_files_v1';
    const BG_CONCURRENCY = 4;

    const sidebarEl = document.querySelector('.wiki-sidebar');
    const contentEl = document.querySelector('.wiki-content');
    if (!sidebarEl || !contentEl) return;

    let docs = [];
    let docMap = new Map();
    let activeSlug = '';
    let inFlightFetches = new Map();
    let fileCache = loadJsonStorage(CACHE_FILES_KEY, {});

    function loadJsonStorage(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch {
            return fallback;
        }
    }

    function saveJsonStorage(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch {
            // Ignore quota or private-browsing storage errors.
        }
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function filenameToSlug(filename) {
        const base = filename.replace(/\.md$/i, '');
        const slug = base
            .toLowerCase()
            .replace(/[^\p{L}\p{N}]+/gu, '-')
            .replace(/^-+|-+$/g, '');
        return slug || encodeURIComponent(base.toLowerCase());
    }

    function filenameToLabel(filename) {
        return filename
            .replace(/\.md$/i, '')
            .replace(/[_-]+/g, ' ')
            .trim();
    }

    function headingToId(text, counts, docSlug) {
        const clean = text
            .replace(/`([^`]*)`/g, '$1')
            .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
            .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
            .replace(/[*_~]+/g, '')
            .trim()
            .toLowerCase()
            .replace(/[^\p{L}\p{N}\s-]/gu, '')
            .replace(/\s+/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-+|-+$/g, '') || 'section';

        const count = (counts.get(clean) || 0) + 1;
        counts.set(clean, count);
        const anchor = count === 1 ? clean : `${clean}-${count}`;
        return {
            anchor,
            id: docSlug ? `${docSlug}--${anchor}` : anchor
        };
    }

    function getArticleEl(slug) {
        for (let i = 0; i < contentEl.children.length; i++) {
            const child = contentEl.children[i];
            if (child.tagName === 'ARTICLE' && child.id === slug) {
                return child;
            }
        }
        return null;
    }

    function decodeBase64Utf8(base64) {
        const clean = base64.replace(/\s+/g, '');
        const bin = atob(clean);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
            bytes[i] = bin.charCodeAt(i);
        }
        return new TextDecoder('utf-8').decode(bytes);
    }

    function isSafeUrl(url) {
        const trimmed = (url || '').trim();
        if (!trimmed) return false;
        const lower = trimmed.toLowerCase();
        if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:text/html')) {
            return false;
        }
        return true;
    }

    function resolveLink(href) {
        const raw = (href || '').trim();
        if (!isSafeUrl(raw)) return { type: 'external', href: '#' };
        if (raw.startsWith('#')) return { type: 'anchor', href: raw };
        if (/^(https?:|mailto:)/i.test(raw)) return { type: 'external', href: raw };

        const hashIdx = raw.indexOf('#');
        const pathPart = (hashIdx >= 0 ? raw.slice(0, hashIdx) : raw).split('?')[0];
        const anchorPart = hashIdx >= 0 ? raw.slice(hashIdx + 1) : '';
        const normalized = pathPart.replace(/^\.\//, '');

        // Match files directly inside DOCS/ (e.g., ARCHITECTURE.md or ./ARCHITECTURE.md)
        if (!normalized.startsWith('../')) {
            const key = normalized.toLowerCase();
            if (docMap.has(key)) {
                const targetDoc = docMap.get(key);
                return {
                    type: 'wiki',
                    target: targetDoc.slug,
                    anchor: anchorPart,
                    href: '#' + targetDoc.slug
                };
            }
        }

        try {
            return {
                type: 'external',
                href: new URL(raw, GITHUB_BLOB_BASE).toString()
            };
        } catch {
            return { type: 'external', href: GITHUB_BLOB_BASE + raw };
        }
    }

    function resolveImageSrc(src) {
        const raw = (src || '').trim();
        if (!isSafeUrl(raw)) return '';
        if (/^(https?:|data:image\/)/i.test(raw)) return raw;
        try {
            return new URL(raw, GITHUB_RAW_BASE).toString();
        } catch {
            return GITHUB_RAW_BASE + raw;
        }
    }

    function renderInline(text) {
        if (!text) return '';

        const tokens = [];
        const stash = (html) => {
            const idx = tokens.length;
            tokens.push(html);
            return `\x00TK${idx}\x00`;
        };

        // 1. Protect inline code spans (`...` or ``...``)
        let s = String(text).replace(/(`+)([\s\S]*?)\1/g, (_, ticks, code) => {
            let content = code;
            if (content.length >= 2 && content.startsWith(' ') && content.endsWith(' ') && /[^\s]/.test(content)) {
                content = content.slice(1, -1);
            }
            return stash(`<code>${escapeHtml(content)}</code>`);
        });

        // 2. Strip HTML comments and preserve explicit <br>
        s = s.replace(/<!--[\s\S]*?-->/g, '');
        s = s.replace(/<br\s*\/?>/gi, () => stash('<br>'));

        // 3. Protect backslash-escaped characters
        s = s.replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, (_, ch) => stash(escapeHtml(ch)));

        // 4. Images: ![alt](url "title")
        s = s.replace(/!\[([^\]]*)\]\(((?:[^()\s]+|\([^()\s]*\))+)(?:\s+"([^"]*)")?\)/g, (_, alt, url, title) => {
            const src = resolveImageSrc(url);
            if (!src) return escapeHtml(alt);
            const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
            return stash(`<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy"${titleAttr}>`);
        });

        // 5. Links: [label](url "title")
        s = s.replace(/\[([^\]]+)\]\(((?:[^()\s]+|\([^()\s]*\))+)(?:\s+"([^"]*)")?\)/g, (_, label, url, title) => {
            const resolved = resolveLink(url);
            const renderedLabel = formatStyledText(label);
            const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
            if (resolved.type === 'wiki') {
                const anchorAttr = resolved.anchor ? ` data-wiki-anchor="${escapeHtml(resolved.anchor)}"` : '';
                return stash(
                    `<a href="${escapeHtml(resolved.href)}" class="wiki-internal-link" data-wiki-target="${escapeHtml(resolved.target)}"${anchorAttr}${titleAttr}>${renderedLabel}</a>`
                );
            }
            if (resolved.type === 'anchor') {
                return stash(`<a href="${escapeHtml(resolved.href)}"${titleAttr}>${renderedLabel}</a>`);
            }
            return stash(
                `<a href="${escapeHtml(resolved.href)}" target="_blank" rel="noopener noreferrer"${titleAttr}>${renderedLabel}</a>`
            );
        });

        // 6. Autolinks: <https://...> or bare https://...
        s = s.replace(/<(https?:\/\/[^\s<>]+)>/gi, (_, url) => {
            const safe = escapeHtml(url);
            return stash(`<a href="${safe}" target="_blank" rel="noopener noreferrer">${safe}</a>`);
        });

        s = s.replace(/(^|[\s(])(https?:\/\/[^\s<>"')\]]+)/gi, (_, prefix, url) => {
            let cleanUrl = url;
            let trailing = '';
            while (/[.,;:!?]$/.test(cleanUrl)) {
                trailing = cleanUrl.slice(-1) + trailing;
                cleanUrl = cleanUrl.slice(0, -1);
            }
            const safe = escapeHtml(cleanUrl);
            return prefix + stash(`<a href="${safe}" target="_blank" rel="noopener noreferrer">${safe}</a>`) + trailing;
        });

        function formatStyledText(chunk) {
            let out = escapeHtml(chunk);
            out = out.replace(/(\*\*\*|___)(?=\S)([\s\S]*?\S)\1/g, '<strong><em>$2</em></strong>');
            out = out.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>');
            out = out.replace(/(?<![\p{L}\p{N}])__(?=\S)([\s\S]*?\S)__(?![\p{L}\p{N}])/gu, '<strong>$1</strong>');
            out = out.replace(/\*(?=\S)([^\n*]*?\S)\*/g, '<em>$1</em>');
            out = out.replace(/(?<![\p{L}\p{N}])_(?=\S)([^\n_]*?\S)_(?![\p{L}\p{N}])/gu, '<em>$1</em>');
            out = out.replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>');
            return out;
        }

        s = formatStyledText(s);

        // Restore stashed tokens (may be nested, e.g. code inside link label)
        let guard = 0;
        while (/\x00TK\d+\x00/.test(s) && guard < 10) {
            s = s.replace(/\x00TK(\d+)\x00/g, (_, idx) => tokens[Number(idx)] ?? '');
            guard++;
        }

        return s;
    }

    function splitTableRow(line) {
        let trimmed = line.trim();
        if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
        if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);

        const cells = [];
        let current = '';
        let inBackticks = 0;

        for (let i = 0; i < trimmed.length; i++) {
            const ch = trimmed[i];
            if (ch === '\\' && i + 1 < trimmed.length && trimmed[i + 1] === '|') {
                current += '|';
                i++;
                continue;
            }
            if (ch === '`') {
                let run = 1;
                while (i + run < trimmed.length && trimmed[i + run] === '`') run++;
                if (inBackticks === 0) inBackticks = run;
                else if (inBackticks === run) inBackticks = 0;
                current += '`'.repeat(run);
                i += run - 1;
                continue;
            }
            if (ch === '|' && inBackticks === 0) {
                cells.push(current.trim());
                current = '';
                continue;
            }
            current += ch;
        }
        cells.push(current.trim());
        return cells;
    }

    function isTableSeparator(line) {
        if (!line || !line.includes('-')) return false;
        const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
        const parts = trimmed.split('|');
        return parts.length >= 1 && parts.every(p => /^\s*:?-{3,}:?\s*$/.test(p));
    }

    function parseTableAlignments(line) {
        const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
        return trimmed.split('|').map(cell => {
            const c = cell.trim();
            if (c.startsWith(':') && c.endsWith(':')) return 'center';
            if (c.endsWith(':')) return 'right';
            if (c.startsWith(':')) return 'left';
            return '';
        });
    }

    function renderBlocks(lines, headingCounts, docSlug) {
        const html = [];
        let i = 0;

        const isBlockStart = (idx) => {
            const l = lines[idx];
            if (l === undefined) return false;
            if (/^\s*$/.test(l)) return true;
            if (/^\s*(```+|~~~+)/.test(l)) return true;
            if (/^\s*#{1,6}\s+/.test(l)) return true;
            if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(l)) return true;
            if (/^\s*>/.test(l)) return true;
            if (/^\s*(?:[-*+]|\d+[.)])\s+/.test(l)) return true;
            if (l.includes('|') && isTableSeparator(lines[idx + 1])) return true;
            return false;
        };

        while (i < lines.length) {
            const line = lines[i];

            // Blank line
            if (/^\s*$/.test(line)) {
                i++;
                continue;
            }

            // Fenced code block
            const fenceMatch = line.match(/^\s*(```+|~~~+)\s*(.*)$/);
            if (fenceMatch) {
                const fenceChar = fenceMatch[1][0];
                const fenceLen = fenceMatch[1].length;
                const lang = fenceMatch[2].trim().split(/\s+/)[0] || '';
                const codeLines = [];
                i++;
                while (i < lines.length) {
                    const closeRe = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
                    if (closeRe.test(lines[i])) {
                        i++;
                        break;
                    }
                    codeLines.push(lines[i]);
                    i++;
                }
                const langAttr = lang ? ` class="language-${escapeHtml(lang)}"` : '';
                const codeBody = escapeHtml(codeLines.join('\n'));
                html.push(
                    `<div class="code-wrapper"><pre><code${langAttr}>${codeBody}</code></pre><button class="copy-btn" type="button">Copy</button></div>`
                );
                continue;
            }

            // Horizontal rule
            if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
                html.push('<hr>');
                i++;
                continue;
            }

            // ATX Heading
            const headingMatch = line.match(/^\s*(#{1,6})\s+(.+?)\s*#*\s*$/);
            if (headingMatch) {
                const level = headingMatch[1].length;
                const rawHeading = headingMatch[2];
                const { id, anchor } = headingToId(rawHeading, headingCounts, docSlug);
                html.push(`<h${level} id="${escapeHtml(id)}" data-anchor="${escapeHtml(anchor)}">${renderInline(rawHeading)}</h${level}>`);
                i++;
                continue;
            }

            // Blockquote
            if (/^\s*>/.test(line)) {
                const quoteLines = [];
                while (i < lines.length && /^\s*>/.test(lines[i])) {
                    quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
                    i++;
                }
                html.push(`<blockquote>${renderBlocks(quoteLines, headingCounts, docSlug)}</blockquote>`);
                continue;
            }

            // GFM Table
            if (line.includes('|') && isTableSeparator(lines[i + 1])) {
                const headers = splitTableRow(line);
                const aligns = parseTableAlignments(lines[i + 1]);
                i += 2;
                const rows = [];
                while (i < lines.length && !/^\s*$/.test(lines[i]) && lines[i].includes('|')) {
                    rows.push(splitTableRow(lines[i]));
                    i++;
                }

                const ths = headers.map((h, col) => {
                    const align = aligns[col] ? ` style="text-align:${aligns[col]}"` : '';
                    return `<th${align}>${renderInline(h)}</th>`;
                }).join('');

                const trs = rows.map(row => {
                    const tds = headers.map((_, col) => {
                        const align = aligns[col] ? ` style="text-align:${aligns[col]}"` : '';
                        return `<td${align}>${renderInline(row[col] || '')}</td>`;
                    }).join('');
                    return `<tr>${tds}</tr>`;
                }).join('');

                html.push(
                    `<div class="wiki-table-wrap"><table class="env-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`
                );
                continue;
            }

            // Lists (unordered & ordered, including nested)
            const listMatch = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
            if (listMatch) {
                const listResult = parseList(lines, i, headingCounts);
                html.push(listResult.html);
                i = listResult.nextIndex;
                continue;
            }

            // Paragraph
            const paraLines = [line.trim()];
            i++;
            while (i < lines.length && !isBlockStart(i)) {
                paraLines.push(lines[i].trim());
                i++;
            }
            html.push(`<p>${renderInline(paraLines.join(' '))}</p>`);
        }

        return html.join('\n');
    }

    function parseList(lines, startIdx, headingCounts) {
        const firstMatch = lines[startIdx].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        const baseIndent = firstMatch[1].length;
        const isOrdered = /^\d+[.)]$/.test(firstMatch[2]);
        const tag = isOrdered ? 'ol' : 'ul';
        const items = [];
        let i = startIdx;

        while (i < lines.length) {
            if (/^\s*$/.test(lines[i])) {
                // Look ahead to see if list continues at same or deeper indent
                let look = i + 1;
                while (look < lines.length && /^\s*$/.test(lines[look])) look++;
                const nextMatch = look < lines.length ? lines[look].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/) : null;
                if (nextMatch && nextMatch[1].length >= baseIndent) {
                    i = look;
                    continue;
                }
                break;
            }

            const m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
            if (!m || m[1].length < baseIndent) break;

            if (m[1].length > baseIndent) {
                // Nested list attached to previous item
                const nested = parseList(lines, i, headingCounts);
                if (items.length > 0) {
                    items[items.length - 1] += '\n' + nested.html;
                } else {
                    items.push(nested.html);
                }
                i = nested.nextIndex;
                continue;
            }

            const itemOrdered = /^\d+[.)]$/.test(m[2]);
            if (itemOrdered !== isOrdered) break;

            let itemText = m[3];
            i++;

            // Gather continuation lines or nested blocks under this item
            const subBlocks = [];
            while (i < lines.length) {
                if (/^\s*$/.test(lines[i])) break;
                const nextList = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
                if (nextList) {
                    if (nextList[1].length > baseIndent) {
                        const nested = parseList(lines, i, headingCounts);
                        subBlocks.push(nested.html);
                        i = nested.nextIndex;
                        continue;
                    }
                    break;
                }
                if (/^\s*(```+|~~~+|#{1,6}\s+|>\s?|([-*_])(?:\s*\2){2,}\s*$)/.test(lines[i])) {
                    break;
                }
                itemText += ' ' + lines[i].trim();
                i++;
            }

            // Task list checkbox support
            let renderedItem;
            const taskMatch = itemText.match(/^\[([ xX])\]\s+(.*)$/);
            if (taskMatch) {
                const checked = taskMatch[1].toLowerCase() === 'x' ? ' checked' : '';
                renderedItem = `<input type="checkbox" disabled${checked}> ${renderInline(taskMatch[2])}`;
            } else {
                renderedItem = renderInline(itemText);
            }

            if (subBlocks.length > 0) {
                renderedItem += '\n' + subBlocks.join('\n');
            }
            items.push(renderedItem);
        }

        const lis = items.map(item => `<li>${item}</li>`).join('');
        return {
            html: `<${tag}>${lis}</${tag}>`,
            nextIndex: i
        };
    }

    function renderMarkdown(markdown, docSlug) {
        const normalized = String(markdown || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        const lines = normalized.split('\n');
        const headingCounts = new Map();
        return renderBlocks(lines, headingCounts, docSlug);
    }

    // ==========================================
    // Wiki Navigation & UI Rendering
    // ==========================================

    function showArticle(slug, anchorId) {
        if (!docs.length) return;
        const exists = docs.some(d => d.slug === slug);
        const targetSlug = exists ? slug : docs[0].slug;
        activeSlug = targetSlug;

        sidebarEl.querySelectorAll('.wiki-nav-link').forEach(link => {
            link.classList.toggle('active', link.dataset.target === targetSlug);
        });

        contentEl.querySelectorAll('.wiki-article').forEach(article => {
            article.classList.toggle('active', article.id === targetSlug);
        });

        const targetDoc = docs.find(d => d.slug === targetSlug);
        if (targetDoc && !targetDoc.loaded) {
            loadDoc(targetDoc).then(() => {
                if (anchorId && activeSlug === targetSlug) {
                    scrollToAnchor(anchorId);
                }
            });
        } else if (anchorId) {
            scrollToAnchor(anchorId);
        }
    }

    function scrollToAnchor(anchorId) {
        const activeArticle = getArticleEl(activeSlug);
        if (!activeArticle || !anchorId) return;
        const targetEl = activeArticle.querySelector(`[data-anchor="${CSS.escape(anchorId)}"]`) ||
            activeArticle.querySelector(`#${CSS.escape(activeSlug + '--' + anchorId)}`);
        if (targetEl) {
            targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }

    function buildDocsModel(items) {
        const mdItems = items
            .filter(item => item && item.type === 'file' && /\.md$/i.test(item.name))
            .sort((a, b) => {
                const aReadme = /^readme\.md$/i.test(a.name);
                const bReadme = /^readme\.md$/i.test(b.name);
                if (aReadme && !bReadme) return -1;
                if (!aReadme && bReadme) return 1;
                return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
            });

        const usedSlugs = new Set();
        return mdItems.map(item => {
            let slug = filenameToSlug(item.name);
            if (usedSlugs.has(slug)) {
                let n = 2;
                while (usedSlugs.has(`${slug}-${n}`)) n++;
                slug = `${slug}-${n}`;
            }
            usedSlugs.add(slug);

            return {
                name: item.name,
                path: item.path,
                sha: item.sha,
                url: item.url,
                download_url: item.download_url,
                html_url: item.html_url,
                slug,
                label: filenameToLabel(item.name),
                loaded: false,
                renderedSha: null
            };
        });
    }

    function rebuildLayoutFromDocs(newDocs) {
        docs = newDocs;
        docMap = new Map();
        docs.forEach(doc => {
            docMap.set(doc.name.toLowerCase(), doc);
            docMap.set(doc.path.toLowerCase(), doc);
            docMap.set(doc.slug.toLowerCase(), doc);
        });

        // Build sidebar links matching original wiki structure
        const sidebarFragment = document.createDocumentFragment();
        const heading = document.createElement('h3');
        heading.textContent = 'Tux Store Wiki';
        sidebarFragment.appendChild(heading);

        docs.forEach(doc => {
            const link = document.createElement('a');
            link.href = `#${doc.slug}`;
            link.className = 'wiki-nav-link';
            link.dataset.target = doc.slug;
            link.textContent = doc.label;
            link.addEventListener('click', e => {
                e.preventDefault();
                history.replaceState(null, '', '#' + doc.slug);
                showArticle(doc.slug);
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
            sidebarFragment.appendChild(link);
        });

        sidebarEl.innerHTML = '';
        sidebarEl.appendChild(sidebarFragment);

        // Preserve any already-rendered articles if SHA is unchanged
        const existingArticles = new Map();
        contentEl.querySelectorAll('.wiki-article').forEach(el => {
            existingArticles.set(el.id, el);
        });

        const contentFragment = document.createDocumentFragment();
        docs.forEach(doc => {
            const existing = existingArticles.get(doc.slug);
            if (existing && existing.dataset.sha === doc.sha && existing.dataset.loaded === '1') {
                doc.loaded = true;
                doc.renderedSha = doc.sha;
                contentFragment.appendChild(existing);
                return;
            }

            const article = document.createElement('article');
            article.id = doc.slug;
            article.className = 'wiki-article';
            article.dataset.sha = doc.sha || '';

            const cached = fileCache[doc.path];
            if (cached && cached.sha === doc.sha && typeof cached.markdown === 'string') {
                article.innerHTML = renderMarkdown(cached.markdown, doc.slug);
                article.dataset.loaded = '1';
                doc.loaded = true;
                doc.renderedSha = doc.sha;
            } else {
                article.innerHTML = `<p class="wiki-status-msg">Loading <code>${escapeHtml(doc.name)}</code>…</p>`;
            }
            contentFragment.appendChild(article);
        });

        contentEl.innerHTML = '';
        contentEl.appendChild(contentFragment);
    }

    async function fetchMarkdownContent(doc) {
        // Primary: raw download_url provided by GitHub API response (does not consume REST API quota)
        if (doc.download_url) {
            try {
                const res = await fetch(doc.download_url);
                if (res.ok) {
                    return await res.text();
                }
            } catch {
                // Fall back to Contents API endpoint below.
            }
        }

        // Fallback: GitHub Contents API file endpoint
        const apiUrl = doc.url || `https://api.github.com/repos/${OWNER}/${REPO}/contents/${doc.path}?ref=${BRANCH}`;
        const res = await fetch(apiUrl, {
            headers: { 'Accept': 'application/vnd.github+json' }
        });
        if (!res.ok) {
            throw new Error(`GitHub API returned ${res.status} for ${doc.name}`);
        }
        const data = await res.json();
        if (typeof data.content === 'string') {
            return decodeBase64Utf8(data.content);
        }
        throw new Error(`No content returned for ${doc.name}`);
    }

    async function loadDoc(doc) {
        if (doc.loaded && doc.renderedSha === doc.sha) return;

        const article = getArticleEl(doc.slug);
        if (!article) return;

        if (article.dataset.loaded === '1' && article.dataset.sha === (doc.sha || '')) {
            doc.loaded = true;
            doc.renderedSha = doc.sha;
            return;
        }

        const cached = fileCache[doc.path];
        if (cached && cached.sha === doc.sha && typeof cached.markdown === 'string') {
            article.innerHTML = renderMarkdown(cached.markdown, doc.slug);
            article.dataset.sha = doc.sha || '';
            article.dataset.loaded = '1';
            doc.loaded = true;
            doc.renderedSha = doc.sha;
            return;
        }

        if (inFlightFetches.has(doc.path)) {
            return inFlightFetches.get(doc.path);
        }

        const promise = (async () => {
            try {
                const markdown = await fetchMarkdownContent(doc);
                fileCache[doc.path] = { sha: doc.sha, markdown };
                saveJsonStorage(CACHE_FILES_KEY, fileCache);

                const targetArticle = getArticleEl(doc.slug);
                if (targetArticle) {
                    targetArticle.innerHTML = renderMarkdown(markdown, doc.slug);
                    targetArticle.dataset.sha = doc.sha || '';
                    targetArticle.dataset.loaded = '1';
                }
                doc.loaded = true;
                doc.renderedSha = doc.sha;
                const currentDoc = docs.find(d => d.slug === doc.slug);
                if (currentDoc) {
                    currentDoc.loaded = true;
                    currentDoc.renderedSha = doc.sha;
                }
            } catch (err) {
                const targetArticle = getArticleEl(doc.slug);
                if (targetArticle && !doc.loaded) {
                    const fallbackUrl = doc.html_url || `${GITHUB_BLOB_BASE}${encodeURIComponent(doc.name)}`;
                    targetArticle.innerHTML =
                        `<div class="wiki-error-box">` +
                        `<p>Could not load <code>${escapeHtml(doc.name)}</code> (${escapeHtml(err.message)}).</p>` +
                        `<p><button type="button" class="btn wiki-retry-doc-btn">Retry</button> ` +
                        `<a href="${escapeHtml(fallbackUrl)}" target="_blank" rel="noopener noreferrer">View on GitHub</a></p>` +
                        `</div>`;
                    const retryBtn = targetArticle.querySelector('.wiki-retry-doc-btn');
                    if (retryBtn) {
                        retryBtn.addEventListener('click', () => {
                            targetArticle.innerHTML = `<p class="wiki-status-msg">Loading <code>${escapeHtml(doc.name)}</code>…</p>`;
                            loadDoc(doc);
                        });
                    }
                }
            } finally {
                inFlightFetches.delete(doc.path);
            }
        })();

        inFlightFetches.set(doc.path, promise);
        return promise;
    }

    async function preloadRemainingDocs(prioritySlug) {
        const queue = docs.filter(d => d.slug !== prioritySlug && !d.loaded);
        if (!queue.length) return;

        let index = 0;
        const workerCount = Math.min(BG_CONCURRENCY, queue.length);
        const workers = Array.from({ length: workerCount }, async () => {
            while (index < queue.length) {
                const doc = queue[index++];
                await loadDoc(doc);
            }
        });
        await Promise.all(workers);
    }

    function attachContentHandlers() {
        contentEl.addEventListener('click', async e => {
            const copyBtn = e.target.closest('.copy-btn');
            if (copyBtn) {
                const wrapper = copyBtn.closest('.code-wrapper');
                const pre = wrapper ? wrapper.querySelector('pre') : null;
                if (!pre) return;
                const codeText = pre.innerText;
                try {
                    await navigator.clipboard.writeText(codeText);
                    copyBtn.innerText = 'Copied!';
                    copyBtn.style.backgroundColor = 'var(--green, #a6e3a1)';
                    copyBtn.style.color = 'var(--crust, #11111b)';
                    setTimeout(() => {
                        copyBtn.innerText = 'Copy';
                        copyBtn.style.backgroundColor = '';
                        copyBtn.style.color = '';
                    }, 2000);
                } catch (err) {
                    console.error('Failed to copy!', err);
                }
                return;
            }

            const internalLink = e.target.closest('.wiki-internal-link');
            if (internalLink) {
                e.preventDefault();
                const target = internalLink.dataset.wikiTarget;
                const anchor = internalLink.dataset.wikiAnchor || '';
                if (target) {
                    history.replaceState(null, '', '#' + target);
                    showArticle(target, anchor);
                    if (!anchor) {
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                }
            }
        });

        window.addEventListener('hashchange', () => {
            const hashSlug = location.hash ? location.hash.slice(1) : '';
            if (hashSlug) {
                showArticle(hashSlug);
            }
        });
    }

    async function loadDirectory() {
        // Hydrate immediately from cache if available while revalidating from GitHub API
        const cachedDir = loadJsonStorage(CACHE_DIR_KEY, null);
        if (Array.isArray(cachedDir) && cachedDir.length > 0 && docs.length === 0) {
            const cachedDocs = buildDocsModel(cachedDir);
            if (cachedDocs.length > 0) {
                rebuildLayoutFromDocs(cachedDocs);
                const initialSlug = location.hash ? location.hash.slice(1) : cachedDocs[0].slug;
                showArticle(initialSlug);
            }
        }

        try {
            const res = await fetch(API_DIR_URL, {
                headers: { 'Accept': 'application/vnd.github+json' }
            });
            if (!res.ok) {
                throw new Error(`GitHub API returned ${res.status}`);
            }

            const items = await res.json();
            if (!Array.isArray(items)) {
                throw new Error('Unexpected GitHub API response');
            }

            const freshDocs = buildDocsModel(items);
            if (freshDocs.length === 0) {
                sidebarEl.innerHTML = '<h3>Tux Store Wiki</h3><p class="wiki-status-msg">No documentation files found.</p>';
                contentEl.innerHTML = `<p class="wiki-status-msg">No <code>.md</code> files found in <a href="${GITHUB_TREE_URL}" target="_blank" rel="noopener noreferrer">DOCS</a>.</p>`;
                return;
            }

            saveJsonStorage(CACHE_DIR_KEY, items.map(item => ({
                name: item.name,
                path: item.path,
                sha: item.sha,
                type: item.type,
                url: item.url,
                download_url: item.download_url,
                html_url: item.html_url
            })));

            rebuildLayoutFromDocs(freshDocs);

            const requestedSlug = location.hash ? location.hash.slice(1) : freshDocs[0].slug;
            const activeDoc = freshDocs.find(d => d.slug === requestedSlug) || freshDocs[0];
            showArticle(activeDoc.slug);

            // Load active doc first, then preload every remaining .md file in the background
            await loadDoc(activeDoc);
            preloadRemainingDocs(activeDoc.slug);
        } catch (err) {
            // If we already hydrated from cache, silently continue background hydration from cache
            if (docs.length > 0) {
                preloadRemainingDocs(activeSlug);
                return;
            }

            sidebarEl.innerHTML = '<h3>Tux Store Wiki</h3><p class="wiki-status-msg">Failed to load list.</p>';
            contentEl.innerHTML =
                `<div class="wiki-error-box">` +
                `<p>Could not load documentation from GitHub API (${escapeHtml(err.message)}).</p>` +
                `<p><button type="button" class="btn" id="wiki-retry-btn">Retry</button> ` +
                `<a href="${GITHUB_TREE_URL}" target="_blank" rel="noopener noreferrer">View DOCS on GitHub</a></p>` +
                `</div>`;
            const retryBtn = document.getElementById('wiki-retry-btn');
            if (retryBtn) {
                retryBtn.addEventListener('click', () => {
                    sidebarEl.innerHTML = '<h3>Tux Store Wiki</h3><p class="wiki-status-msg">Loading docs…</p>';
                    contentEl.innerHTML = '<p class="wiki-status-msg">Loading documentation from GitHub…</p>';
                    loadDirectory();
                });
            }
        }
    }

    attachContentHandlers();
    loadDirectory();
})();
