 
 
 
 
 
 
 
 
 
 
 
 
 
 

const RecognizeFiles = {

    PDFJS_URL: '/vendor/pdf.min.js',
    PDFJS_WORKER: '/vendor/pdf.worker.min.js',

     
    ACCEPT: '.jpg,.jpeg,.png,.webp,.gif,.pdf,.xlsx,.xls,.docx,.html,.htm,.txt,image/*',

     
 
 
 
 
 
 
 
    MAX_ROWS: 3000,

     
    kindOf(file) {
        const n = (file.name || '').toLowerCase();
        if (/\.(jpe?g|png|webp|gif|bmp)$/.test(n) || (file.type || '').startsWith('image/')) return 'image';
        if (/\.pdf$/.test(n)) return 'pdf';
        
        if (/\.xls$/.test(n)) return 'xls';
        if (/\.xlsx$/.test(n)) return 'xlsx';
        if (/\.docx$/.test(n)) return 'docx';
        if (/\.html?$/.test(n)) return 'html';
        if (/\.txt$/.test(n)) return 'text';
        return null;
    },

    
    
    

     
 
 
 
 
 
 
    async zipEntries(buf) {
        const dv = new DataView(buf);
        const u8 = new Uint8Array(buf);

        
        let eocd = -1;
        for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65558); i--) {
            if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
        }
        if (eocd < 0) throw new Error('это не zip-архив');

        const count = dv.getUint16(eocd + 10, true);
        let p = dv.getUint32(eocd + 16, true);

        const entries = {};
        for (let i = 0; i < count; i++) {
            if (dv.getUint32(p, true) !== 0x02014b50) break;
            const method = dv.getUint16(p + 10, true);
            const compSize = dv.getUint32(p + 20, true);
            const nameLen = dv.getUint16(p + 28, true);
            const extraLen = dv.getUint16(p + 30, true);
            const commLen = dv.getUint16(p + 32, true);
            const localOff = dv.getUint32(p + 42, true);
            const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nameLen));
            entries[name] = { method, compSize, localOff };
            p += 46 + nameLen + extraLen + commLen;
        }
        return { dv, u8, entries };
    },

    async zipRead(zip, name) {
        const e = zip.entries[name];
        if (!e) return null;

        
        
        const nameLen = zip.dv.getUint16(e.localOff + 26, true);
        const extraLen = zip.dv.getUint16(e.localOff + 28, true);
        const start = e.localOff + 30 + nameLen + extraLen;
        const data = zip.u8.subarray(start, start + e.compSize);

        if (e.method === 0) return new TextDecoder().decode(data);
        if (e.method !== 8) throw new Error('неизвестное сжатие в архиве');

        const ds = new DecompressionStream('deflate-raw');
        const stream = new Blob([data]).stream().pipeThrough(ds);
        return await new Response(stream).text();
    },

    
    
    

    async fromXlsx(buf) {
        const zip = await this.zipEntries(buf);

        
        const shared = [];
        const ssXml = await this.zipRead(zip, 'xl/sharedStrings.xml');
        if (ssXml) {
            for (const si of ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
                const parts = [...si[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]);
                shared.push(this.unesc(parts.join('')));
            }
        }

        const names = Object.keys(zip.entries)
            .filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
            .sort((a, b) => (+a.match(/\d+/)[0]) - (+b.match(/\d+/)[0]));

        const lines = [];
        let truncated = false;
        for (const n of names) {
            if (lines.length >= this.MAX_ROWS) { truncated = true; break; }
            const xml = await this.zipRead(zip, n);
            if (!xml) continue;
            for (const r of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
                if (lines.length >= this.MAX_ROWS) { truncated = true; break; }
                const cells = [];
                 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
                const body = r[1].replace(/<c[^>]*\/>/g, '');
                for (const c of body.matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/g)) {
                    const m = c[2].match(/<v>([\s\S]*?)<\/v>/);
                    if (m) {
                        const isStr = c[1].includes('t="s"');
                        cells.push(isStr ? (shared[+m[1]] ?? '') : m[1]);
                        continue;
                    }
                    
                    
                    if (c[1].includes('t="inlineStr"')) {
                        const parts = [...c[2].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]);
                        if (parts.length) cells.push(this.unesc(parts.join('')));
                    }
                }
                const line = cells.filter(x => String(x).trim() !== '').join(' | ');
                if (line.trim()) lines.push(line);
            }
        }
        if (truncated) {
            lines.push(`[файл обрезан: показаны первые ${this.MAX_ROWS} строк]`);
        }
        return lines.join('\n');
    },

    
    
    

     
 
 
 
 
 
 
 
 
 
 
    CFB_MAGIC: [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1],

     
    cfbStreams(buf) {
        const u8 = new Uint8Array(buf);
        const dv = new DataView(buf);
        if (!this.CFB_MAGIC.every((b, i) => u8[i] === b)) throw new Error('не OLE2');

        const ssz = 1 << dv.getUint16(30, true);          
        const msz = 1 << dv.getUint16(32, true);          
        const nFat = dv.getUint32(44, true);
        const dirStart = dv.getUint32(48, true);
        const miniCutoff = dv.getUint32(56, true);
        const miniFatStart = dv.getUint32(60, true);
        const difatStart = dv.getUint32(68, true);
        const nDifat = dv.getUint32(72, true);
        const off = (sec) => (sec + 1) * ssz;

        
        
        const fatSectors = [];
        for (let i = 0; i < Math.min(109, nFat); i++) fatSectors.push(dv.getUint32(76 + i * 4, true));
        let ds = difatStart;
        for (let i = 0; i < nDifat && ds !== 0xFFFFFFFE && ds !== 0xFFFFFFFF; i++) {
            const base = off(ds), per = ssz / 4 - 1;
            for (let j = 0; j < per; j++) {
                const s = dv.getUint32(base + j * 4, true);
                if (s !== 0xFFFFFFFF) fatSectors.push(s);
            }
            ds = dv.getUint32(base + per * 4, true);
        }

        const fat = [];
        for (const s of fatSectors) {
            const base = off(s);
            for (let j = 0; j < ssz / 4; j++) fat.push(dv.getUint32(base + j * 4, true));
        }

        const chain = (start, table) => {
            const out = [];
            let s = start, guard = 0;
            while (s !== 0xFFFFFFFE && s !== 0xFFFFFFFF && s !== undefined && guard++ < 1e6) {
                out.push(s);
                s = table[s];
            }
            return out;
        };
        const join = (parts, size) => {
            let total = 0;
            for (const p of parts) total += p.length;
            const out = new Uint8Array(total);
            let at = 0;
            for (const p of parts) { out.set(p, at); at += p.length; }
            return size < total ? out.subarray(0, size) : out;
        };
        const read = (start, size, table, secSize, secOff) =>
            join(chain(start, table).map((s) => u8.subarray(secOff(s), secOff(s) + secSize)), size >>> 0);

        
        const dir = read(dirStart, 0xFFFFFFFF, fat, ssz, off);
        const ddv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
        const entries = [];
        for (let p = 0; p + 128 <= dir.length; p += 128) {
            const nameLen = ddv.getUint16(p + 64, true);
            if (!nameLen) continue;
            entries.push({
                name: new TextDecoder('utf-16le').decode(dir.subarray(p, p + Math.max(0, nameLen - 2))),
                type: dir[p + 66],
                start: ddv.getUint32(p + 116, true),
                size: ddv.getUint32(p + 120, true),
            });
        }

        
        const root = entries.find((e) => e.type === 5);
        const miniFatBytes = read(miniFatStart, 0xFFFFFFFF, fat, ssz, off);
        const mdv = new DataView(miniFatBytes.buffer, miniFatBytes.byteOffset, miniFatBytes.byteLength);
        const miniFat = [];
        for (let i = 0; i + 4 <= miniFatBytes.length; i += 4) miniFat.push(mdv.getUint32(i, true));
        const mini = root ? read(root.start, root.size, fat, ssz, off) : new Uint8Array(0);

        const out = {};
        for (const e of entries) {
            if (e.type !== 2) continue;
            out[e.name] = (e.size < miniCutoff && root)
                ? read(e.start, e.size, miniFat, msz, (s) => s * msz).subarray(0, e.size)
                : read(e.start, e.size, fat, ssz, off);
        }
        return out;
    },

     
    biffStr(b, dv, o, cch, grbit) {
        const wide = grbit & 0x01;
        if (wide) return new TextDecoder('utf-16le').decode(b.subarray(o, o + cch * 2));
        
        let s = '';
        for (let i = 0; i < cch; i++) s += String.fromCharCode(b[o + i]);
        return s;
    },

     
    fromBiff(stream) {
        const dv = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);

        
        const recs = [];
        for (let p = 0; p + 4 <= stream.length;) {
            const type = dv.getUint16(p, true);
            const len = dv.getUint16(p + 2, true);
            const data = stream.subarray(p + 4, p + 4 + len);
            p += 4 + len;
            if (type === 0x003C && recs.length) recs[recs.length - 1].cont.push(data);
            else recs.push({ type, data, cont: [] });
        }

        
        
        const sst = [];
        const sstRec = recs.find((r) => r.type === 0x00FC);
        if (sstRec) {
            const chunks = [sstRec.data, ...sstRec.cont];
            const total = new DataView(sstRec.data.buffer, sstRec.data.byteOffset).getUint32(4, true);
            let ci = 0, o = 8;
            const dvOf = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
            for (let i = 0; i < total; i++) {
                while (ci < chunks.length && o + 3 > chunks[ci].length) { ci++; o = 0; }
                if (ci >= chunks.length) break;
                let b = chunks[ci], d = dvOf(b);
                const cch = d.getUint16(o, true); o += 2;
                let grbit = b[o]; o += 1;
                let rich = 0, ext = 0;
                if (grbit & 0x08) { rich = d.getUint16(o, true); o += 2; }
                if (grbit & 0x04) { ext = d.getUint32(o, true); o += 4; }

                let s = '', left = cch;
                while (left > 0) {
                    if (o >= b.length) {
                        if (++ci >= chunks.length) break;
                        b = chunks[ci]; d = dvOf(b); o = 0;
                        grbit = b[o]; o += 1;
                    }
                    const wide = grbit & 0x01;
                    const avail = wide ? (b.length - o) >> 1 : (b.length - o);
                    const take = Math.min(left, avail);
                    s += this.biffStr(b, d, o, take, grbit);
                    o += wide ? take * 2 : take;
                    left -= take;
                }
                o += rich * 4 + ext;
                sst.push(s);
            }
        }

         
        const rk = (v) => {
            let num;
            if (v & 0x02) num = v >> 2;
            else {
                const tmp = new DataView(new ArrayBuffer(8));
                tmp.setInt32(4, v & 0xFFFFFFFC, true);
                num = tmp.getFloat64(0, true);
            }
            return (v & 0x01) ? num / 100 : num;
        };
        const fmt = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000));

        const rows = new Map();
        const put = (r, c, v) => {
            if (v === '' || v == null) return;
            if (!rows.has(r)) rows.set(r, new Map());
            rows.get(r).set(c, v);
        };

        let formulaCell = null;
        for (const r of recs) {
            const b = r.data;
            if (!b.length) continue;
            const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
            switch (r.type) {
                case 0x00FD:                                   
                    put(d.getUint16(0, true), d.getUint16(2, true), sst[d.getUint32(6, true)] || '');
                    break;
                case 0x0204:                                   
                    put(d.getUint16(0, true), d.getUint16(2, true),
                        this.biffStr(b, d, 9, d.getUint16(6, true), b[8]));
                    break;
                case 0x027E:                                   
                    put(d.getUint16(0, true), d.getUint16(2, true), fmt(rk(d.getInt32(6, true))));
                    break;
                case 0x00BD: {                                 
                    const row = d.getUint16(0, true), first = d.getUint16(2, true);
                    for (let i = 0; i * 6 + 10 <= b.length; i++) {
                        put(row, first + i, fmt(rk(d.getInt32(4 + i * 6 + 2, true))));
                    }
                    break;
                }
                case 0x0203:                                   
                    put(d.getUint16(0, true), d.getUint16(2, true), fmt(d.getFloat64(6, true)));
                    break;
                case 0x0006: {                                 
                    const row = d.getUint16(0, true), col = d.getUint16(2, true);
                    
                    
                    if (b[12] === 0xFF && b[13] === 0xFF) {
                        if (b[6] === 0x00) formulaCell = [row, col];
                    } else {
                        put(row, col, fmt(d.getFloat64(6, true)));
                    }
                    break;
                }
                case 0x0207:                                   
                    if (formulaCell) {
                        put(formulaCell[0], formulaCell[1],
                            this.biffStr(b, d, 3, d.getUint16(0, true), b[2]));
                        formulaCell = null;
                    }
                    break;
                default: break;
            }
        }

        const lines = [];
        let truncated = false;
        for (const r of [...rows.keys()].sort((a, b) => a - b)) {
            if (lines.length >= this.MAX_ROWS) { truncated = true; break; }
            const cells = rows.get(r);
            const line = [...cells.keys()].sort((a, b) => a - b)
                .map((c) => String(cells.get(c)).trim()).filter(Boolean).join(' | ');
            if (line.trim()) lines.push(line);
        }
        if (truncated) lines.push(`[файл обрезан: показаны первые ${this.MAX_ROWS} строк]`);
        return lines.join('\n');
    },

     
 
 
 
 
 
 
 
    async fromXls(buf) {
        const u8 = new Uint8Array(buf);
        if (u8[0] === 0x50 && u8[1] === 0x4B) return await this.fromXlsx(buf);   

        if (!this.CFB_MAGIC.every((b, i) => u8[i] === b)) {
            const head = new TextDecoder().decode(u8.subarray(0, 512)).toLowerCase();
            if (/<html|<table|<\?xml|<workbook/.test(head)) {
                
                
                let str = new TextDecoder('utf-8').decode(u8);
                if (str.includes('�')) str = new TextDecoder('windows-1251').decode(u8);
                return this.fromHtml(str);
            }
            throw new Error('файл не похож на книгу Excel');
        }

        const streams = this.cfbStreams(buf);
        const key = Object.keys(streams).find((n) => /^(workbook|book)$/i.test(n));
        if (!key) throw new Error('в файле нет листа Excel');
        return this.fromBiff(streams[key]);
    },

    
    
    

    async fromDocx(buf) {
        const zip = await this.zipEntries(buf);
        const xml = await this.zipRead(zip, 'word/document.xml');
        if (!xml) throw new Error('в файле нет word/document.xml');

        return xml
            
            
            .replace(/<\/w:p>/g, '\n')
            .replace(/<w:br[^>]*\/>/g, '\n')
            .replace(/<w:tab[^>]*\/>/g, ' | ')
            .replace(/<[^>]+>/g, '')
            .split('\n').map(s => this.unesc(s).trim()).filter(Boolean).join('\n');
    },

    
    
    

    fromHtml(str) {
        const doc = new DOMParser().parseFromString(str, 'text/html');
        doc.querySelectorAll('script, style').forEach(e => e.remove());
        
        
        doc.querySelectorAll('td, th').forEach(e => { e.textContent = e.textContent + ' | '; });
        return (doc.body ? doc.body.innerText || doc.body.textContent : '')
            .split('\n').map(s => s.replace(/\s+/g, ' ').replace(/\s*\|\s*$/, '').trim())
            .filter(Boolean).join('\n');
    },

    
    
    

    async loadPdfJs() {
        if (window.pdfjsLib) return window.pdfjsLib;
        await new Promise((ok, err) => {
            const s = document.createElement('script');
            s.src = this.PDFJS_URL;
            s.onload = ok;
            s.onerror = () => err(new Error('не удалось загрузить pdf.js'));
            document.head.appendChild(s);
        });
        if (!window.pdfjsLib) throw new Error('pdf.js не инициализировался');
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = this.PDFJS_WORKER;
        return window.pdfjsLib;
    },

     
 
 
 
 
     
 
 
 
 
 
 
 
 
 
 
    PDF_MAX_PAGES: 60,
    PDF_MAX_SCAN: 20,

     
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
    PDF_PROBE_PAGES: 6,
    PDF_DRAW_PER_CHAR: 20,

     
    plural(n, one, few, many) {
        const d = Math.abs(n) % 10, h = Math.abs(n) % 100;
        if (d === 1 && h !== 11) return one;
        if (d >= 2 && d <= 4 && (h < 10 || h >= 20)) return few;
        return many;
    },

     
 
 
 
 
    async fromPdf(buf, onProgress, forceImages) {
        const pdfjs = await this.loadPdfJs();
        const pdf = await pdfjs.getDocument({ data: buf }).promise;

        
        
        const set = await this.projectSheets(pdf, onProgress);
        if (set) return this.fromProjectSet(pdf, set, onProgress);

        const maxPages = forceImages ? 0 : Math.min(pdf.numPages, this.PDF_MAX_PAGES);
        let text = '';
        let probeChars = 0, probeOps = 0, probed = 0;
        for (let i = 1; i <= maxPages; i++) {
            if (onProgress) onProgress(`читаю страницу ${i} из ${maxPages}`);
            const page = await pdf.getPage(i);
            const c = await page.getTextContent();
            const pageText = c.items.map(t => t.str).join(' ');
            
            
            text += pageText + '\n\f';

            if (probed < this.PDF_PROBE_PAGES) {
                probed++;
                probeChars += pageText.replace(/\s/g, '').length;
                try {
                    probeOps += (await page.getOperatorList()).fnArray.length;
                } catch (e) {   }
            }
        }

        const pageNote = (n, taken, tail) => `В файле ${n} ${
            this.plural(n, 'страница', 'страницы', 'страниц')}, ${taken}. ${tail}`;

        
        const drawn = probeChars > 0 && probeOps / probeChars > this.PDF_DRAW_PER_CHAR;

        
        
        if (!drawn && text.replace(/\s/g, '').length > 200) {
            return {
                text: text.trim(), images: [],
                note: pdf.numPages > maxPages
                    ? pageNote(pdf.numPages, `прочитаны первые ${maxPages}`,
                        'Остальное в смету не попало.')
                    : '',
            };
        }

        
        
        
        const note = drawn
            ? 'Файл нарисован линиями, а не набран текстом (чертёж или таблица) — ' +
              'читаю страницы как изображения.'
            : '';

        
        
        
        
        
        
        const sift = pdf.numPages > this.PDF_MAX_SCAN;
        const images = [], pageNums = [];
        let photos = 0, last = 0;
        for (let i = 1; i <= pdf.numPages && images.length < this.PDF_MAX_SCAN; i++) {
            if (onProgress) onProgress(`готовлю изображение страницы ${i} из ${pdf.numPages}`);
            const page = await pdf.getPage(i);
            last = i;
            if (sift && await this.isPhotoPage(page)) { photos++; continue; }
            images.push(await this.renderPage(page));
            pageNums.push(i);
        }
        const tail = [];
        if (photos) tail.push(`Пропущено страниц с фотографиями и картинками: ${photos}.`);
        if (last < pdf.numPages) tail.push('Остальные добавьте отдельно кнопкой «+».');
        return {
            text: '', images,
            pageNames: sift ? pageNums.map(n => `стр. ${n}`) : null,
            
            noteHead: drawn && last >= pdf.numPages && !photos ? 'Читаю как изображение' : '',
            note: [note, last < pdf.numPages
                ? pageNote(pdf.numPages, `взяты ${images.length}`, tail.join(' '))
                : tail.join(' ')].filter(Boolean).join(' '),
        };
    },

     
 
 
 
 
 
    async renderCrop(page, box, maxPx) {
        const vp1 = page.getViewport({ scale: 1 });
        const wPt = vp1.width * (box.x1 - box.x0) / 100, hPt = vp1.height * (box.y1 - box.y0) / 100;
        const scale = maxPx / Math.max(wPt, hPt);
        const vp = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(wPt * scale);
        canvas.height = Math.round(hPt * scale);
        const dx = vp.width * box.x0 / 100, dy = vp.height * box.y0 / 100;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp, intent: 'print',
            transform: [1, 0, 0, 1, -dx, -dy] }).promise;
        return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
    },

     
    async renderPage(page) {
        const vp = page.getViewport({ scale: 2 });
        const canvas = document.createElement('canvas');
        canvas.width = vp.width;
        canvas.height = vp.height;
        
        
        
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp, intent: 'print' }).promise;
        return RecognizeFiles.shrink(canvas);
    },

     
 
 
 
 
 
 
 
 
    async isPhotoPage(page) {
        try {
            const vp1 = page.getViewport({ scale: 1 });
            const vp = page.getViewport({ scale: 200 / vp1.width });
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(vp.width));
            canvas.height = Math.max(1, Math.round(vp.height));
            const ctx = canvas.getContext('2d');
            await page.render({ canvasContext: ctx, viewport: vp, intent: 'print' }).promise;
            const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            let white = 0, color = 0, n = 0;
            for (let k = 0; k < d.length; k += 4) {
                const r = d[k], g = d[k + 1], b = d[k + 2];
                n++;
                if (r > 235 && g > 235 && b > 235) white++;
                else if (Math.max(r, g, b) - Math.min(r, g, b) > 40) color++;
            }
            return n > 0 && white / n < 0.40 && color / n > 0.03;
        } catch (e) {
            return false;   
        }
    },

    
    
    

     
 
 
 
 
    SHEET_TITLE_RE: /^(план|схема|обмерн|экспликац|визуализац|развёртк|развертк|потол|монтаж\s*объ|спецификац|ведомость|содержание|пояснительн|обложка|фасад|разрез|аксонометр)/i,

     
 
 
 
    STAMP_WORD_RE: /^(формат|лист|листов|изм\.|кол\.?\s?уч|согласовано|инв\.|взам\.|стади|масштаб|разработал|разраб\.|проверил|проектировал|н\.?\s?контр|утверд|гип|заказчик|подп|дата|№\s?док|рабочая\s+документаци|примечани)/i,

     
    STAMP_ADDR_RE: /(обл\.|область|р-н|район|ул\.|улица|пос\.|посёл|поселок|д\.\s?\d|уч\.\s?\d|кв-л|квартал\s*\d|г\.\s?[А-ЯЁ])/i,

     
 
 
 
    STAMP_ROLE_RE: /(разработал|разраб\.|проверил|проектировал|нормоконтр|н\.\s?контр|утвердил|гип\b|нач\.\s?отд)/i,

     
 
 
 
 
    TABLE_ROW_RE: /(м²|м2|\bВт\b|\bм³|м3\/ч)|^\d+[.,]\d+\s|^\d+\s*этаж/i,

     
 
 
 
 
 
 
 
 
 
 
 
 
    sheetTitle(lines, gost) {
        const t = this.sheetTitleOld(lines, gost);
        if (!gost || /^[А-ЯЁ]/.test(t)) return t;
        
        
        
        const k = lines.findIndex(s => /^Лист\s*Стадия/i.test(s));
        for (let i = k - 1; k > 0 && i >= 0 && i >= k - 10; i--) {
            const s = (lines[i] || '').trim();
            if (s.length >= 4 && s.length <= 90 && this.SHEET_TITLE_RE.test(s)) return s;
        }
        return t;
    },

    sheetTitleOld(lines, gost) {
        const head = () => lines.find(s => s.length <= 90 && this.SHEET_TITLE_RE.test(s)) || '';
        if (!gost) {
            const h = head();
            if (h) return h;
        }
        
        
        for (let i = lines.length - 1; i >= 0 && i >= lines.length - 10; i--) {
            const s = (lines[i] || '').trim();
            if (!s || s.length > 90 || s.length < 4) continue;
            
            
            if (!/[А-Яа-яЁё]{3}/.test(s)) continue;
            
            
            if (/^[а-яё]/.test(s)) continue;
            if (this.STAMP_WORD_RE.test(s) || this.STAMP_ADDR_RE.test(s)) continue;
            if (this.STAMP_ROLE_RE.test(s) || this.TABLE_ROW_RE.test(s)) continue;
            return s;
        }
        return gost ? head() : '';
    },

    
    
    
    
    
    
    
    
    

    SPEC_HEAD_RE: /наименован/i,
    SPEC_HEAD_ART_RE: /(артикул|код\b|код\s+(продукции|изделия)|обозначение)/i,
    SPEC_UNIT_RE: /^(шт\.?|м\.?|п\.?\s?м\.?|пог\.?\s?м\.?|компл\.?|к-т|кг|л|м2|м²|упак\.?|бухта|рулон|пара|ед\.?)$/i,
    SPEC_NUM_RE: /^\d+([.,]\d+)?$/,

     
 
 
 
 
 
    specRow(line) {
        const m = String(line || '').match(/^(\d{1,3})\s+(.+)$/);
        if (!m) return null;
        const t = m[2].split(/\s+/);
        let u = -1;
        for (let i = t.length - 2; i >= 1; i--) {
            if (this.SPEC_UNIT_RE.test(t[i]) && this.SPEC_NUM_RE.test(t[i + 1])) { u = i; break; }
        }
        if (u < 2) return null;
        const qty = parseFloat(t[u + 1].replace(',', '.'));
        const unit = t[u].replace(/\.$/, '');
        let j = u - 1;
        const mf = [];
        while (j >= 1 && mf.length < 3 && !/\d/.test(t[j]) && /^[A-ZА-ЯЁa-z]/.test(t[j]) && !/^[а-яё]/.test(t[j])) {
            mf.unshift(t[j]);
            j--;
        }
        const isArt = w => /\d/.test(w) && /^[A-Za-zА-Яа-я0-9][A-Za-zА-Яа-я0-9.\-\/]{3,}$/.test(w) &&
            (!/^\d+([.,]\d+)?(мм|м)?$/.test(w) || /^\d{5,}$/.test(w));
        const codes = [];
        let art = null, take = 1;
        if (j >= 1 && isArt(t[j])) {
            art = t[j];
            codes.push(art);
            for (let w = 2; w <= 3 && j - w + 1 >= 1; w++) {
                const seg = t.slice(j - w + 1, j + 1);
                if (seg.every(x => /^[A-Za-z0-9.\-]+$/.test(x))) { codes.push(seg.join(' ')); take = w; }
            }
            j--;
        }
        const name = t.slice(0, j + 1).join(' ');
        if (!/[а-яё]{3}/i.test(name)) return null;
        return { pos: m[1], name, art, codes, maker: mf.join(' ') || null, unit, qty, _take: take };
    },

     
 
 
 
 
    specRows(sheets, titles) {
        const out = [];
        sheets.forEach((lines, k) => {
            for (let h = 0; h < lines.length; h++) {
                if (!this.SPEC_HEAD_RE.test(lines[h]) || !this.SPEC_HEAD_ART_RE.test(lines[h])) continue;
                let section = null;
                for (let b = h - 1; b >= 0 && b >= h - 4; b--) {
                    if (/^спецификац/i.test(lines[b])) { section = lines[b]; break; }
                }
                section = section || (titles && titles[k]) || null;
                for (let i = h + 1; i < lines.length; i++) {
                    if (this.SPEC_HEAD_RE.test(lines[i]) && this.SPEC_HEAD_ART_RE.test(lines[i])) break;
                    const r = this.specRow(lines[i]);
                    if (r) out.push(Object.assign(r, { page: k + 1, section }));
                }
            }
        });
        return out;
    },

     
    STAMP_GOST_RE: /(Кол\.?\s?уч|Изм\.|№\s?док|N\s?докум|Подп\.\s?и\s?дата|Инв\.\s?№\s?подл|Взам\.\s?инв)/i,

     
    SHEET_CONTENTS_RE: /^(содержание|обложка|ведомость\s*(листов|рабочих|чертеж))/i,

     
    SHEET_SKIP_RE: /развёртк|развертк/i,

     
 
 
 
    SHEET_KINDS: [
        { kind: 'heat', label: 'отопление и тёплые полы',
          re: /т[её]пл\S*\s*пол|отоплен|радиатор|конвектор|котельн|теплоснаб/i },
        { kind: 'water', label: 'водоснабжение и канализация',
          re: /сантех|водоснаб|водопровод|канализ|водоотвед/i },
        { kind: 'vent', label: 'вентиляция и кондиционирование',
          re: /вентиляц|кондиционир/i },
        { kind: 'plan', label: 'планы помещений',
          re: /экспликац|обмерн|планировочн|перепланировк|план\s*(\S+\s*)?этаж|поэтажн/i },
    ],

     
 
 
 
 
 
 
 
 
 
 
 
 
 
 
    roomsScore(p) {
        let s = 0;
        if (p.expl) s += p.explBefore ? 4 : 10;
        if (/после\s*перепланировк|план\s*(\S+\s*)?этаж|поэтажн/i.test(p.title)) s += 3;
        else if (/планировочн/i.test(p.title)) s += 2;
        else s += 1;
        return s;
    },

     
    async pageLines(page) {
        let c;
        try { c = await page.getTextContent(); } catch (e) { return []; }
        const lines = [];
        let cur = '';
        for (const t of c.items) {
            cur += t.str || '';
            if (t.hasEOL) { lines.push(cur); cur = ''; }
        }
        if (cur) lines.push(cur);
        return lines.map(s => this.undouble(s.replace(/\s+/g, ' ').trim())).filter(Boolean);
    },

     
 
 
 
 
 
 
 
 
 
 
 
    undouble(s) {
        const t = s.split(' ');
        let dbl = 0;
        const out = t.map(w => {
            const h = w.length / 2;
            if (w.length >= 2 && w.length % 2 === 0 && w.slice(0, h) === w.slice(h)) { dbl++; return w.slice(0, h); }
            return w;
        });
        return dbl >= Math.max(2, Math.ceil(t.length * 0.6)) ? out.join(' ') : s;
    },

     
 
 
 
 
 
 
 
 
 
 
 
     
 
 
 
    itemCenter(vp, t) {
        const [x, y] = vp.convertToViewportPoint(t.transform[4] + (t.width || 0) / 2, t.transform[5] + (t.height || 0) / 3);
        return { cx: Math.round(x / vp.width * 1000) / 10, cy: Math.round(y / vp.height * 1000) / 10 };
    },

    async pageLabels(page) {
        let c;
        try { c = await page.getTextContent(); } catch (e) { return []; }
        const vp = page.getViewport({ scale: 1 });
        const out = [];
        for (const t of c.items) {
            const s = String(t.str || '').replace(/\s+/g, '').trim();
            const mark = /^(РД|КВ|КП|Р|К)-\d{1,2}$/.test(s);
            if (!mark && !/^S=[\d.,]+м/i.test(s)) continue;
            const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]);
            out.push({ s, mark, x: Math.round(x / vp.width * 1000) / 10, y: Math.round(y / vp.height * 1000) / 10, ...this.itemCenter(vp, t) });
        }
        const marks = out.filter(l => l.mark);
        const column = l => marks.filter(m => Math.abs(m.x - l.x) < 1).length >= 3;
        return out.filter(l => !l.mark || !column(l)).concat(this.loopLabels(c.items, vp));
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
    LOOP_NAME_RE: /^(?:Контур|Петля)\s*(?:№\s*)?(\d{1,2}(?:\.\d{1,2})?)(?:\s?([А-ЯЁA-Zа-яё]{1,2}))?$/i,
    LOOP_LEN_RE: /^L\s*=\s*(\d{1,3}(?:[.,]\d{1,2})?)(?![\d.,])\s*(?:м|\[м\])?\.?$/,
    LOOP_STEP_RE: /^[Шш]аг\s*(?:укладки\s*)?[=:-]?\s*(\d{2,3})\s*(?:мм)?\.?$/,
    loopLabels(items, vp) {
        const its = [];
        for (const t of items) {
            const s = String(t.str || '').replace(/\s+/g, ' ').trim();
            if (!s) continue;
            const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]);
            const px = x / vp.width * 100;
            its.push({ t, s, x: Math.round(px * 10) / 10, y: Math.round(y / vp.height * 1000) / 10,
                end: px + (t.width || 0) / vp.width * 100 });
        }
        
        
        
        const line = o => {
            const row = its.filter(q => Math.abs(q.y - o.y) < 0.5 && q.x >= o.x - 0.05).sort((a, b) => a.x - b.x);
            const out = [];
            let end = null;
            for (const q of row) {
                if (end !== null && q.x - end > 1) break;
                out.push(q.s);
                end = Math.max(end === null ? q.end : end, q.end);
            }
            
            return out.join(' ').replace(/\s+/g, ' ').replace(/(\d)\s*[•·]\s*(\d)/g, '$1.$2');
        };
        const names = [], lens = [], steps = [];
        let defStep = null;
        for (const o of its) {
            let m;
            if (/^(Контур|Петля)/i.test(o.s) && (m = line(o).match(this.LOOP_NAME_RE))) names.push({ t: o.t, n: m[1] + (m[2] || ''), x: o.x, y: o.y });
            else if (/^L\s*=/.test(o.s) && (m = line(o).match(this.LOOP_LEN_RE))) lens.push({ v: parseFloat(m[1].replace(',', '.')), x: o.x, y: o.y });
            else if (/^[Шш]аг/.test(o.s) && (m = line(o).match(this.LOOP_STEP_RE))) steps.push({ v: +m[1], x: o.x, y: o.y });
            else if (!defStep && (m = o.s.match(/шаг\s+укладки[^.;]{0,40}?(\d{2,3})\s*мм/i))) defStep = +m[1];
        }
        if (!names.length || !lens.length) return [];
        
        const near = (arr, l) => arr.filter(o => Math.abs(o.x - l.x) < 1.5 && o.y > l.y && o.y - l.y < 6)
            .sort((a, b) => (a.y - l.y) - (b.y - l.y))[0];
        const out = [], seen = new Set();
        for (const l of names) {
            const len = near(lens, l);
            if (!len || seen.has(l.n)) continue;
            const st = near(steps, l);
            const step = st ? st.v : defStep;
            
            if (!step || len.v > 150) continue;
            seen.add(l.n);
            out.push({ s: `Контур ${l.n}: L=${len.v} м, шаг ${step} мм`, loop: l.n, len: len.v, step, mark: false,
                x: l.x, y: l.y, ...this.itemCenter(vp, l.t) });
        }
        return out;
    },

     
 
 
 
 
 
 
    async pageWords(page) {
        let c;
        try { c = await page.getTextContent(); } catch (e) { return []; }
        const vp = page.getViewport({ scale: 1 });
        const out = [];
        for (const t of c.items) {
            const s = String(t.str || '').replace(/\s+/g, ' ').trim();
            
            
            const isArea = /^\d{1,3}[.,]\d{1,2}\s*м/.test(s);
            if (!isArea && (s.length < 3 || s.length > 40 || !/[А-Яа-яЁё]{3}/.test(s))) continue;
            const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]);
            out.push({ s, x: Math.round(x / vp.width * 1000) / 10, y: Math.round(y / vp.height * 1000) / 10, ...this.itemCenter(vp, t) });
        }
        return out;
    },

     
 
 
 
 
 
 
 
    async pageFixtures(page) {
        let c;
        try { c = await page.getTextContent(); } catch (e) { return null; }
        const vp = page.getViewport({ scale: 1 });
        const items = c.items.map(t => {
            const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]);
            return { s: String(t.str || '').replace(/\s+/g, ' ').trim(), x: x / vp.width * 100, y: y / vp.height * 100,
                ...this.itemCenter(vp, t) };
        }).filter(i => i.s);
        const head = items.find(i => /спецификаци[яи]\s+сантехн/i.test(i.s));
        if (!head) return null;
        
        const marka = items.filter(i => /^марка$/i.test(i.s) && i.y > head.y && i.y < head.y + 8)
            .sort((a, b) => (a.y - b.y) || Math.abs(a.x - head.x) - Math.abs(b.x - head.x))[0];
        if (!marka) return null;
        const col = items.filter(i => /^\d{1,2}$/.test(i.s) && Math.abs(i.x - marka.x) < 2.5 && i.y > marka.y)
            .sort((a, b) => a.y - b.y);
        const rows = [];
        for (const m of col) {
            if (rows.length && m.y - rows[rows.length - 1].y > 6) break;   
            rows.push({ mark: m.s, y: m.y, x: m.x, text: [] });
        }
        if (!rows.length) return null;
        const note = items.find(i => /^примечани/i.test(i.s) && Math.abs(i.y - marka.y) < 1 && i.x > marka.x);
        const xMax = note ? note.x - 0.3 : 100;
        const yMax = rows[rows.length - 1].y + 2.5;
        for (const i of items) {
            if (i.x <= marka.x + 1 || i.x >= xMax || i.y <= marka.y + 0.5 || i.y > yMax || /^\d{1,2}$/.test(i.s)) continue;
            const r = rows.reduce((b, r) => Math.abs(r.y - i.y) < Math.abs(b.y - i.y) ? r : b, rows[0]);
            r.text.push(i);
        }
        const spec = {};
        rows.forEach(r => {
            const t = r.text.sort((a, b) => (a.y - b.y) || (a.x - b.x)).map(i => i.s).join(' ').replace(/\s+/g, ' ').trim();
            if (t) spec[r.mark] = t;
        });
        const colX = rows[0].x;
        const marks = items.filter(i => /^\d{1,2}$/.test(i.s) && spec[i.s] && Math.abs(i.x - colX) > 2.5)
            .map(i => ({ s: i.s, cx: i.cx, cy: i.cy }));
        return Object.keys(spec).length ? { spec, marks } : null;
    },

     
 
 
 
 
 
 
 
    async pageExplication(page) {
        let c;
        try { c = await page.getTextContent(); } catch (e) { return null; }
        const vp = page.getViewport({ scale: 1 });
        const items = c.items.map(t => {
            const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]);
            return { s: String(t.str || '').replace(/\s+/g, ' ').trim(), x: x / vp.width * 100, y: y / vp.height * 100,
                x1: (x + (t.width || 0)) / vp.width * 100 };
        }).filter(i => i.s);
        const heads = items.filter(i => /^экспликаци/i.test(i.s) && !/до\s*перепланировк/i.test(i.s));
        for (const head of heads) {
            const near = i => i.y > head.y && i.y < head.y + 8 && i.x > head.x - 15 && i.x < head.x + 40;
            const hNum = items.filter(i => near(i) && /^(№|№\s*п\/п|поз\.?|номер)$/i.test(i.s)).sort((a, b) => a.y - b.y)[0];
            const hName = items.filter(i => near(i) && /^(помещени|наименовани|назначени)/i.test(i.s)).sort((a, b) => a.y - b.y)[0];
            const hArea = items.filter(i => near(i) && /^(s\b|s,|s\s|площад)/i.test(i.s)).sort((a, b) => a.y - b.y)[0];
            if (!hNum || !hName || !hArea || !(hNum.x < hName.x && hName.x < hArea.x)) continue;
            const top = Math.max(hNum.y, hName.y, hArea.y);
            const col = items.filter(i => /^\d{1,3}[а-яa-z]?$/i.test(i.s) && Math.abs(i.x - hNum.x) < 2 && i.y > top + 0.3)
                .sort((a, b) => a.y - b.y);
            const rows = [];
            for (const m of col) {
                if (rows.length && m.y - rows[rows.length - 1].y > 5) break;
                rows.push({ num: m.s, y: m.y, name: [], area: null });
            }
            if (rows.length < 2) continue;
            const step = (rows[rows.length - 1].y - rows[0].y) / Math.max(1, rows.length - 1);
            const yMax = rows[rows.length - 1].y + step * 0.6;
            const nearest = i => rows.reduce((b, r) => Math.abs(r.y - i.y) < Math.abs(b.y - i.y) ? r : b, rows[0]);
            let total = null;
            for (const i of items) {
                if (i.y <= top + 0.3) continue;
                const num = /^\d{1,4}([.,]\d{1,2})?$/.test(i.s) ? parseFloat(i.s.replace(',', '.')) : null;
                if (i.x >= hArea.x - 1.5 && i.x < hArea.x + 8) {
                    
                    const m = i.s.match(/^(\d{1,4}[.,]\d{1,2})\s*(м|$)/);
                    if (m && i.y > yMax && i.y < yMax + step * 2.5) { total = parseFloat(m[1].replace(',', '.')); continue; }
                    if (num !== null && i.y <= yMax) { const r = nearest(i); if (r.area === null) r.area = num; }
                } else if (i.x >= hName.x - 1.5 && i.x < hArea.x - 0.5 && i.y <= yMax && !/^\d+$/.test(i.s)) {
                    nearest(i).name.push(i);
                }
            }
            const out = rows.map(r => ({
                num: r.num,
                name: r.name.sort((a, b) => (a.y - b.y) || (a.x - b.x)).map(i => i.s).join(' ').replace(/\s+/g, ' ').trim(),
                area: r.area,
            }));
            if (out.some(r => !r.name || !(r.area > 0))) continue;
            const sum = out.reduce((a, r) => a + r.area, 0);
            if (total !== null && Math.abs(sum - total) > 0.05) continue;   
            return { rows: out, total: total !== null ? total : Math.round(sum * 100) / 100 };
        }
        return this.explicationFromLines(await this.pageLines(page));
    },

     
    EXPL_HEAD_RE: /^(№|N|поз\.?)[^а-яё]{0,5}(наименован|помещен|назначен)/i,
     
    EXPL_ROW_RE: /^(\d{1,3}(?:[.,]\d{1,2})?)\s+(\D.*?)\s+(\d{1,4}[.,]\d{1,2})\s*м[²2]\s*(?:(\d{1,5})\s*Вт)?$/i,
     
    EXPL_TOTAL_RE: /^(\d{1,5}[.,]\d{1,2})\s*м[²2]\s*(?:(\d{1,6})\s*Вт)?$/i,

     
 
 
 
 
 
 
 
 
 
 
 
    explicationFromLines(lines) {
        for (let h = 0; h < lines.length; h++) {
            if (!this.EXPL_HEAD_RE.test(lines[h])) continue;
            const rows = [];
            let total = null, heatTotal = null;
            for (let i = h + 1; i < lines.length; i++) {
                const m = lines[i].match(this.EXPL_ROW_RE);
                if (m) {
                    rows.push({ num: m[1], name: m[2].trim(),
                        area: parseFloat(m[3].replace(',', '.')),
                        heat: m[4] ? parseInt(m[4], 10) : null });
                    continue;
                }
                const t = lines[i].match(this.EXPL_TOTAL_RE);
                if (t && rows.length) {
                    total = parseFloat(t[1].replace(',', '.'));
                    heatTotal = t[2] ? parseInt(t[2], 10) : null;
                }
                break;
            }
            if (rows.length < 2) continue;
            const sum = rows.reduce((a, r) => a + r.area, 0);
            
            if (total !== null && Math.abs(sum - total) > 0.05) continue;
            return { rows, total: total !== null ? total : Math.round(sum * 100) / 100,
                heatTotal, src: 'lines' };
        }
        return this.explicationPlain(lines);
    },

     
 
 
 
 
 
    explicationPlain(lines) {
        for (let h = 0; h < lines.length; h++) {
            if (!/^экспликац\S*\s+помещен/i.test(lines[h]) || lines[h].length > 60) continue;
            const rows = [];
            let total = null;
            for (let i = h + 1; i < lines.length && i < h + 80; i++) {
                const m = lines[i].match(/^(\d{1,3})\s+([А-Яа-яЁё].*?)\s+(\d{1,4}[.,]\d{1,2})$/);
                if (m) { rows.push({ num: m[1], name: m[2].trim(), area: parseFloat(m[3].replace(',', '.')), heat: null }); continue; }
                const t = lines[i].match(/^общая\s+площадь.*?:\s*(\d{1,5}[.,]\d{1,2})$/i);
                if (t && rows.length) total = parseFloat(t[1].replace(',', '.'));
                if (rows.length) break;     
            }
            if (rows.length < 2) continue;
            const sum = rows.reduce((a, r) => a + r.area, 0);
            if (total !== null && Math.abs(sum - total) > 0.05 * rows.length + 0.05) continue;
            return { rows, total: total !== null ? total : Math.round(sum * 100) / 100, heatTotal: null, src: 'lines' };
        }
        return null;
    },

     
 
 
 
 
 
 
 
 
 
    async projectSheets(pdf, onProgress) {
        if (pdf.numPages < 6) return null;
        const sheets = [];
        for (let i = 1; i <= pdf.numPages; i++) {
            if (onProgress) onProgress(`смотрю названия листов: ${i} из ${pdf.numPages}`);
            sheets.push(await this.pageLines(await pdf.getPage(i)));
        }
        
        
        
        
        
        const gost = sheets.filter(l => l.some(s => this.STAMP_GOST_RE.test(s))).length > pdf.numPages / 2;

        const pages = [];
        for (let i = 1; i <= pdf.numPages; i++) {
            const lines = sheets[i - 1];
            const title = this.sheetTitle(lines, gost);
            let kind = null;
            const usable = title && !this.SHEET_CONTENTS_RE.test(title) && !this.SHEET_SKIP_RE.test(title);
            if (usable) {
                const k = this.SHEET_KINDS.find(k => k.re.test(title));
                if (k) kind = k.kind;
            }
            
            
            const expl = usable ? lines.find(s => s.length <= 90 && /^экспликац/i.test(s)) : null;
            if (expl && !kind) kind = 'plan';
            pages.push({ num: i, title, kind, lines, expl: !!expl,
                explBefore: !!expl && /до\s*перепланировк/i.test(expl) });
        }

        
        
        const address = this.projectAddress(pages);
        const freq = new Map();
        pages.forEach(p => new Set(p.lines).forEach(s => freq.set(s, (freq.get(s) || 0) + 1)));
        const stamp = new Set([...freq].filter(([, n]) => n > pages.length / 2).map(([s]) => s));
        pages.forEach(p => {
            p.text = p.kind ? this.sheetText(p.lines, stamp) : '';
            p.notes = this.sheetNotes(p.lines, stamp, p.title, !!p.kind);
            delete p.lines;
        });

        const titled = pages.filter(p => p.title).length;
        const found = pages.filter(p => p.kind);
        if (titled < pdf.numPages * 0.6 || !found.length || titled - found.length < 3) return null;

        
        
        let rooms = found.filter(p => p.kind === 'plan');
        if (rooms.length) {
            
            const best = Math.max(...rooms.map(p => this.roomsScore(p)));
            rooms = rooms.filter(p => this.roomsScore(p) === best);
        } else {
            rooms = found.filter(p => p.kind === 'heat');
            if (!rooms.length) rooms = found.filter(p => p.kind === 'water');
            if (!rooms.length) rooms = found.filter(p => p.kind === 'vent');
        }
        rooms = rooms.slice(0, this.PDF_MAX_SCAN);

        const visual = pages.filter(p => /^визуализац/i.test(p.title)).length;
        
        
        const spec = gost ? this.specRows(sheets, pages.map(p => p.title)) : [];
        return { pages, rooms, found, visual, other: pdf.numPages - found.length - visual,
            notes: this.collectNotes(pages), address, gost, spec };
    },

     
 
 
 
 
 
 
    SHEET_TEXT_MAX: 4000,
    sheetText(lines, stamp) {
        const out = lines.filter(s => !stamp.has(s) &&
            !/^([hHнН]\s*=\s*)?\d{1,3}(\s\d{3})*$/.test(s) && s.length > 1);
        return out.join('\n').slice(0, this.SHEET_TEXT_MAX);
    },

     
 
 
 
 
 
    projectAddress(pages) {
        for (const p of pages.slice(0, 4)) {
            const hit = p.lines.find(s => /^адрес\s*(объекта)?\s*:/i.test(s));
            if (hit) return hit.replace(/^адрес\s*(объекта)?\s*:\s*/i, '').trim();
        }
        for (const p of pages) {
            const k = p.lines.findIndex(s => /^расположение\s+объекта$/i.test(s));
            if (k >= 0) return p.lines.slice(k + 1, k + 3).join(' ').replace(/\s+/g, ' ').trim();
        }
        return '';
    },

     
 
 
 
 
 
    async pageWindowLabels(page) {
        let c;
        try { c = await page.getTextContent(); } catch (e) { return []; }
        const vp = page.getViewport({ scale: 1 });
        const items = c.items.map(t => String(t.str || '').replace(/\s+/g, ' ').trim());
        
        
        const START = /^окн[оа]\s+(\(|в\s)/i;
        const out = [];
        for (let i = 0; i < c.items.length; i++) {
            if (!START.test(items[i]) || items[i].length > 60) continue;
            
            
            let text = items[i];
            for (let j = i + 1; j < items.length && j < i + 12 && !START.test(items[j]); j++) text += ' ' + items[j];
            const mm = re => { const m = text.match(re); return m ? parseInt(m[1].replace(/\s/g, ''), 10) : null; };
            const h = mm(/h\s*окна\s*=\s*([\d\s]+)/i);
            let sill = mm(/h\s*от\s*пола\s*=\s*([\d\s]+)/i);
            const floor = /в\s*пол/i.test(items[i]);
            if (sill === null && floor) sill = 0;
            if (!h) continue;
            const t = c.items[i];
            const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]);
            out.push({ n: out.length + 1, s: items[i], h: h / 1000, sill: sill === null ? null : sill / 1000, floor,
                x: Math.round(x / vp.width * 1000) / 10, y: Math.round(y / vp.height * 1000) / 10,
                
                px: t.transform[4], py: t.transform[5], pw: t.width || 0 });
        }
        try { await this.pageLeaders(page, out); } catch (e) {   }
        return out;
    },

     
 
 
 
 
 
 
 
 
 
 
    async pageLeaders(page, labels) {
        const OPS = window.pdfjsLib && window.pdfjsLib.OPS;
        if (!OPS || !labels.length) return;
        const list = await page.getOperatorList();
        const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3],
            m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
        const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
        let ctm = [1, 0, 0, 1, 0, 0];
        const stack = [], segs = [];
        for (let i = 0; i < list.fnArray.length; i++) {
            const fn = list.fnArray[i], a = list.argsArray[i];
            if (fn === OPS.save) stack.push(ctm);
            else if (fn === OPS.restore) ctm = stack.pop() || ctm;
            else if (fn === OPS.transform) ctm = mul(ctm, a);
            
            
            else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); if (Array.isArray(a[0]) && a[0].length === 6) ctm = mul(ctm, a[0]); }
            else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() || ctm;
            else if (fn === OPS.constructPath) {
                const ops = a[0], co = a[1];
                let k = 0, cur = null, start = null;
                const push = (p, q) => { if (p && q && (p[0] !== q[0] || p[1] !== q[1])) segs.push([p, q]); };
                for (const op of ops) {
                    if (op === OPS.moveTo) { cur = ap(ctm, co[k], co[k + 1]); start = cur; k += 2; }
                    else if (op === OPS.lineTo) { const p = ap(ctm, co[k], co[k + 1]); push(cur, p); cur = p; k += 2; }
                    else if (op === OPS.curveTo) { const p = ap(ctm, co[k + 4], co[k + 5]); push(cur, p); cur = p; k += 6; }
                    else if (op === OPS.curveTo2 || op === OPS.curveTo3) { const p = ap(ctm, co[k + 2], co[k + 3]); push(cur, p); cur = p; k += 4; }
                    else if (op === OPS.rectangle) {
                        const [x, y, w, h] = [co[k], co[k + 1], co[k + 2], co[k + 3]]; k += 4;
                        const p = [ap(ctm, x, y), ap(ctm, x + w, y), ap(ctm, x + w, y + h), ap(ctm, x, y + h)];
                        push(p[0], p[1]); push(p[1], p[2]); push(p[2], p[3]); push(p[3], p[0]);
                        cur = start = p[0];
                    } else if (op === OPS.closePath) { push(cur, start); cur = start; }
                }
            }
        }
        const vp = page.getViewport({ scale: 1 });
        const tol = 1.2;
        const near = (p, q) => Math.abs(p[0] - q[0]) < tol && Math.abs(p[1] - q[1]) < tol;
        for (const l of labels) {
            const x0 = l.px, x1 = l.px + (l.pw || 40), yb = l.py;
            
            
            
            let under = segs.filter(([p, q]) => Math.abs(p[1] - q[1]) < 0.5 && p[1] <= yb + 2 && p[1] >= yb - 40 &&
                Math.min(p[0], q[0]) <= x0 + 3 && Math.max(p[0], q[0]) >= x1 - 10);
            if (!under.length) continue;
            const topY = Math.max(...under.map(s => s[0][1]));
            const lowY = Math.min(...under.filter(s => topY - s[0][1] < 30).map(s => s[0][1]));
            under = under.filter(s => Math.abs(s[0][1] - lowY) < 0.6);
            
            
            
            const inBox = p => p[0] >= x0 - 1.5 && p[0] <= Math.max(x1, ...under.map(u => Math.max(u[0][0], u[1][0]))) + 1.5 &&
                p[1] >= lowY - 1.5 && p[1] <= yb + 14;
            const frame = new Set(segs.filter(s => inBox(s[0]) && inBox(s[1])));
            let best = null;
            for (const u of under) {
                for (const end of [u[0], u[1]]) {
                    let cur = end, used = new Set([...under, ...frame]), steps = 0;
                    while (steps < 3) {
                        const next = segs.filter(s => !used.has(s) && (near(s[0], cur) || near(s[1], cur)));
                        if (next.length !== 1) break;       
                        const s = next[0];
                        used.add(s);
                        cur = near(s[0], cur) ? s[1] : s[0];
                        steps++;
                    }
                    if (!steps) continue;
                    const d = Math.hypot(cur[0] - (x0 + x1) / 2, cur[1] - yb);
                    if (!best || d > best.d) best = { d, p: cur };
                }
            }
            if (best && best.d > 8) {
                const [vx, vy] = vp.convertToViewportPoint(best.p[0], best.p[1]);
                l.wx = Math.round(vx / vp.width * 1000) / 10;
                l.wy = Math.round(vy / vp.height * 1000) / 10;
            }
        }
    },

    
    
    
    
    
    
    
    
    
    
    

    NOTE_HEAD_RE: /^примечани[ея]\s*:?/i,
    
    NOTE_END_RE: /^(условные\s+обозначения|спецификаци|экспликаци|ведомость|разрез|вид\s)/i,
    
    NOTE_ASK_RE: /^(уточнить|предусмотреть|выполнить|необходимо|обязательно|не\s+допускается|запрещается|согласовать|проверить)/i,
    NOTE_BLOCK_MAX: 1600,
    NOTES_MAX: 12000,

     
 
 
 
 
    sheetNotes(lines, stamp, title, isSystem) {
        
        
        const own = lines.filter(s => !stamp.has(s) || this.NOTE_HEAD_RE.test(s));
        const out = [];
        if (/^пояснительн/i.test(title || '')) {
            const t = own.filter(s => !/^[\d\s.,]+$/.test(s)).join('\n').trim();
            if (t) out.push(t.slice(0, this.NOTE_BLOCK_MAX * 2));
            return out;
        }
        for (let i = 0; i < own.length; i++) {
            if (!this.NOTE_HEAD_RE.test(own[i])) continue;
            const buf = [own[i].replace(this.NOTE_HEAD_RE, '').trim()].filter(Boolean);
            for (let j = i + 1; j < own.length && j < i + 60; j++) {
                if (this.NOTE_END_RE.test(own[j]) || this.NOTE_HEAD_RE.test(own[j])) break;
                buf.push(own[j]);
            }
            const t = this.noteText(buf);
            if (t) out.push(t.slice(0, this.NOTE_BLOCK_MAX));
        }
        
        
        
        
        
        if (!out.length) {
            const nb = this.numberedNotes(own);
            if (nb) out.push(nb.slice(0, this.NOTE_BLOCK_MAX));
        }
        if (isSystem) {
            for (let i = 0; i < own.length; i++) {
                if (!this.NOTE_ASK_RE.test(own[i])) continue;
                
                
                let t = own[i];
                for (let j = i + 1; j < own.length && j < i + 4 && /^[а-яё(]/.test(own[j]); j++) t += ' ' + own[j];
                if (!out.some(b => b.includes(own[i]))) out.push(t);
            }
        }
        return out;
    },

     
 
 
 
 
 
    NOTE_NUM_RE: /^(\d{1,2})\.\s*[А-ЯЁ]/,
    numberedNotes(lines) {
        for (let i = 0; i < lines.length; i++) {
            const m = lines[i].match(this.NOTE_NUM_RE);
            if (!m || m[1] !== '1') continue;
            const buf = [lines[i]];
            let next = 2, items = [lines[i]];
            for (let j = i + 1; j < lines.length && j < i + 60; j++) {
                const s = lines[j];
                if (this.NOTE_END_RE.test(s) || this.NOTE_HEAD_RE.test(s)) break;
                const k = s.match(this.NOTE_NUM_RE);
                if (k) {
                    if (+k[1] !== next) break;
                    next++;
                    items.push(s);
                } else if (!/^[а-яёa-z(«"\d-]/.test(s) || buf.length - items.length > 6) break;
                buf.push(s);
            }
            if (items.length < 2) continue;
            const tabular = items.filter(s => /\d+[.,]\d+\s*(м²|м2)?\s*$/i.test(s)).length;
            if (tabular * 2 >= items.length) continue;
            const t = this.noteText(buf);
            if (t) return t;
        }
        return '';
    },

     
 
 
 
 
 
 
 
 
 
    noteText(buf) {
        const lines = buf.map(s => s.trim()).filter(s => s && !/^[\d\s.,×xх*/-]+$/.test(s));
        if (!lines.length) return '';
        const numbered = /^\d{1,2}\.\s*\S/.test(lines[0]);
        const joined = lines.join(' ').replace(/\s+/g, ' ').trim();
        const words = joined.split(' ').filter(w => /[а-яё]{3}/i.test(w)).length;
        
        
        if (!numbered && (words < 12 || !/[а-яё]{2,}[.!](\s|$)/i.test(joined))) return '';
        return joined.replace(/\s(?=\d{1,2}\.\s*[А-ЯЁA-Z])/g, '\n').trim();
    },

     
 
 
 
    collectNotes(pages) {
        const byText = new Map();
        for (const p of pages) {
            for (const t of (p.notes || [])) {
                const key = t.toLowerCase().replace(/[^а-яёa-z\d]/g, '');
                if (!key) continue;
                
                
                let curKey = byText.has(key) ? key : null;
                if (!curKey) for (const k of byText.keys()) if (k.includes(key) || key.includes(k)) { curKey = k; break; }
                const cur = curKey && byText.get(curKey);
                if (cur) {
                    if (!cur.sheets.includes(p.num)) cur.sheets.push(p.num);
                    if (key.length > curKey.length) { byText.delete(curKey); cur.text = t; byText.set(key, cur); }
                } else byText.set(key, { sheets: [p.num], title: p.title, text: t });
            }
        }
        const out = [];
        let total = 0;
        for (const n of byText.values()) {
            if (total + n.text.length > this.NOTES_MAX) break;
            out.push(n);
            total += n.text.length;
        }
        return out;
    },

     
 
 
 
 
    ENG_KINDS: ['heat', 'water', 'vent'],
    ENG_PER_KIND: 2,
    
    ENG_LIMIT: { vent: 1 },
    ENG_SHORT: { heat: 'отопление и тёплые полы', water: 'сантехника', vent: 'вентиляция' },

     
 
 
 
 
    ENG_SKIP_GOST_RE: /^система\s|спецификац|3d|\bвид\b|узел|узлы|обвязк|схема\s+сетей|аксонометр|ведомост|общие\s+данные|титул|компоновк|котельн/i,

     
 
 
 
 
 
 
 
 
 
    engSheets(set, kind, inRooms) {
        const all = set.found.filter(p => p.kind === kind && !inRooms.has(p.num));
        const plain = all.slice(0, this.ENG_LIMIT[kind] || this.ENG_PER_KIND);
        if (!set.gost) return plain;
        const plans = all.filter(p => /план/i.test(p.title) && !this.ENG_SKIP_GOST_RE.test(p.title));
        if (!plans.length) return plain;
        if (kind === 'vent') return plans.slice(0, 1);
        const perFloor = kind === 'heat' ? 2 : 1;
        const byFloor = new Map();
        for (const p of plans) {
            const f = this.sheetFloor(p.title);
            const key = f === null ? '?' : String(f);
            if (!byFloor.has(key)) byFloor.set(key, []);
            if (byFloor.get(key).length < perFloor) byFloor.get(key).push(p);
        }
        
        const floors = Math.min(3, Math.max(1, set.rooms.length));
        return [].concat(...byFloor.values()).slice(0, perFloor * floors);
    },

     
    sheetLabel(p) {
        return `${p.num} «${p.title.replace(/[«»"]/g, '')}»`;
    },

     
 
 
 
 
    sheetFloor(title) {
        const s = String(title || '').toLowerCase();
        if (/подвал|цокол/.test(s)) return 0;
        if (/мансард|чердак/.test(s)) return 'm';
        const m = s.match(/(\d)\s*-?\s*(?:й|го|ого|ый|ой)?\s*этаж/);
        if (m) return +m[1];
        
        const m2 = s.match(/этаж\s*№?\s*0*(\d)/);
        if (m2) return +m2[1];
        if (/перв[а-я]*\s*этаж/.test(s)) return 1;
        if (/втор[а-я]*\s*этаж/.test(s)) return 2;
        if (/трет[а-я]*\s*этаж/.test(s)) return 3;
        return null;
    },

     
 
 
 
 
 
 
 
 
 
    pairRoomSheet(p, k, total, rooms) {
        if (rooms.length === 1) return 0;
        const f = this.sheetFloor(p.title);
        if (f !== null) {
            const hits = rooms.map((r, i) => this.sheetFloor(r.title) === f ? i : -1).filter(i => i >= 0);
            if (hits.length === 1) return hits[0];
        }
        const anyFloor = rooms.some(r => this.sheetFloor(r.title) !== null);
        if (!anyFloor && f === null && total === rooms.length) return k;
        return null;
    },

    async fromProjectSet(pdf, set, onProgress) {
        const images = [];
        for (let k = 0; k < set.rooms.length; k++) {
            const p = set.rooms[k];
            if (onProgress) onProgress(`готовлю лист ${p.num} (${k + 1} из ${set.rooms.length})`);
            images.push(await this.renderPage(await pdf.getPage(p.num)));
        }

        
        
        const inRoomsSet = new Set(set.rooms.map(p => p.num));
        set.eng = [];
        
        
        set.roomWords = [];
        
        
        
        
        set.roomWalls = [];
        
        set.roomTables = [];
        for (const p of set.rooms) {
            const page = await pdf.getPage(p.num);
            set.roomWords.push(await this.pageWords(page));
            set.roomTables.push(p.expl ? await this.pageExplication(page) : null);
            let walls = null;
            if (typeof RecognizeGeo !== 'undefined') {
                try { walls = await RecognizeGeo.wallsOf(page, p.text); } catch (e) { walls = null; }
            }
            set.roomWalls.push(walls);
        }

        
        
        
        set.winSheet = null;
        if (set.rooms.length === 1) {
            const cand = set.pages.find(p => p.kind === 'plan' && /h\s*окна\s*=/i.test(p.text || ''));
            if (cand) {
                const page = await pdf.getPage(cand.num);
                const labels = await this.pageWindowLabels(page);
                if (labels.length) {
                    if (onProgress) onProgress(`готовлю лист ${cand.num}`);
                    set.winSheet = { num: cand.num, title: cand.title, labels, img: await this.renderPage(page) };
                    
                    
                    
                    const m = 7;
                    const box = {
                        x0: Math.max(0, Math.min(...labels.map(l => l.x)) - m),
                        x1: Math.min(100, Math.max(...labels.map(l => l.x)) + m),
                        y0: Math.max(0, Math.min(...labels.map(l => l.y)) - m),
                        y1: Math.min(100, Math.max(...labels.map(l => l.y)) + m),
                    };
                    try {
                        set.winSheet.crop = { box, b64: await this.renderCrop(page, box, 2000) };
                        
                        
                        
                        if (set.rooms[0].num !== cand.num) {
                            set.winSheet.cropRooms = await this.renderCrop(await pdf.getPage(set.rooms[0].num), box, 2000);
                            set.winSheet.roomsNum = set.rooms[0].num;
                        }
                    } catch (e) {   }
                }
            }
        }
        for (const kind of this.ENG_KINDS) {
            const list = this.engSheets(set, kind, inRoomsSet);
            for (let k = 0; k < list.length; k++) {
                const p = list[k];
                if (onProgress) onProgress(`готовлю лист ${p.num}`);
                const page = await pdf.getPage(p.num);
                set.eng.push({ kind, num: p.num, title: p.title, text: p.text,
                    roomSheet: kind === 'vent' ? null : this.pairRoomSheet(p, k, list.length, set.rooms),
                    labels: kind === 'heat' ? await this.pageLabels(page) : [],
                    
                    symbols: kind === 'heat' && typeof RecognizeGeo !== 'undefined'
                        ? await RecognizeGeo.heaterSymbols(page).catch(() => []) : [],
                    scale: typeof RecognizeGeo !== 'undefined' ? RecognizeGeo.scaleOf(p.text) : 100,
                    fixtures: kind === 'water' ? await this.pageFixtures(page) : null,
                    img: await this.renderPage(page) });
            }
        }

        
        
        
        
        const used = set.rooms.length + set.eng.length;
        const skipped = pdf.numPages - used;
        const note = [
            `Помещения — с ${set.rooms.length > 1 ? 'листов' : 'листа'} ${
                set.rooms.map(p => this.sheetLabel(p)).join(', ')}.`,
            set.eng.length ? `Следом: ${set.eng.map(e => `${e.num} — ${this.ENG_SHORT[e.kind] || e.kind}`).join(', ')}.` : '',
            skipped > 0 ? `Пропущено ${skipped} из ${pdf.numPages} ${this.plural(pdf.numPages, 'страницы', 'страниц', 'страниц')}` +
                (set.visual ? ` (${set.visual} — визуализации)` : '') + '.' : '',
        ].filter(Boolean).join(' ');

        return {
            text: '', images,
            pageNames: set.rooms.map(p => `лист ${this.sheetLabel(p)}`),
            project: set,
            noteHead: 'Комплект листов проекта',
            note,
        };
    },

     
    shrink(canvas) {
        const max = 1600;
        const k = Math.min(1, max / Math.max(canvas.width, canvas.height));
        if (k === 1) return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
        const c2 = document.createElement('canvas');
        c2.width = Math.round(canvas.width * k);
        c2.height = Math.round(canvas.height * k);
        c2.getContext('2d').drawImage(canvas, 0, 0, c2.width, c2.height);
        return c2.toDataURL('image/jpeg', 0.85).split(',')[1];
    },

    unesc(s) {
        return String(s)
            .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
            .replace(/&amp;/g, '&');
    },

    
    
    

     
 
 
 
 
 
    async extract(file, onProgress, opts) {
        const kind = this.kindOf(file);
        if (!kind) throw new Error('Формат не поддерживается: ' + (file.name || ''));

        if (kind === 'image') return { kind, text: '', images: [] };   

        if (onProgress) onProgress('читаю файл');

        if (kind === 'html' || kind === 'text') {
            const str = await file.text();
            const text = kind === 'html' ? this.fromHtml(str) : str;
            return { kind, text: text.trim(), images: [] };
        }

        const buf = await file.arrayBuffer();

        if (kind === 'xlsx') return { kind, text: (await this.fromXlsx(buf)).trim(), images: [] };
        if (kind === 'xls') return { kind, text: (await this.fromXls(buf)).trim(), images: [] };
        if (kind === 'docx') return { kind, text: (await this.fromDocx(buf)).trim(), images: [] };
        if (kind === 'pdf') {
            const r = await this.fromPdf(buf, onProgress, !!(opts && opts.forceImages));
            return { kind, text: r.text, images: r.images, note: r.note,
                pageNames: r.pageNames || null, project: r.project || null,
                noteHead: r.noteHead || '' };
        }
        throw new Error('Формат не поддерживается');
    },
};

window.RecognizeFiles = RecognizeFiles;
