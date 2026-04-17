document.addEventListener("DOMContentLoaded", () => {
    const lessonListElement = document.getElementById("lesson-list");
    const contentArea = document.getElementById("content-area");
    
    let appStructure = null;
    let flatLessonsList = []; // Liste plate pour l'outil d'export
    const lessonCache = {};

    // --- INITIALISATION ---
    async function init() {
        try {
            const response = await fetch("index.json");
            if (!response.ok) throw new Error("index.json introuvable");
            appStructure = await response.json();
            
            buildSidebar(appStructure);
            buildFlatLessonsList();
            setupExportTool();
        } catch (error) {
            contentArea.innerHTML = "<p>Erreur: Impossible de charger index.json.</p>";
            console.error(error);
        }
    }

    async function fetchLessonData(path) {
        if (lessonCache[path]) return lessonCache[path];
        const response = await fetch(path);
        if (!response.ok) throw new Error("Erreur de chargement");
        const data = await response.json();
        lessonCache[path] = data; 
        return data;
    }

    // Préparer une liste linéaire de toutes les leçons pour l'export (ex: HSK1 L1, HSK1 L2...)
    function buildFlatLessonsList() {
        const folders = Object.keys(appStructure).sort();
        folders.forEach(folder => {
            appStructure[folder].forEach(filename => {
                const num = filename.match(/\d+/)[0];
                flatLessonsList.push({
                    hsk: folder,
                    lessonNum: num,
                    filename: filename,
                    path: `${folder}/${filename}`,
                    label: `${folder} - Leçon ${num}`
                });
            });
        });
    }

    // --- GESTION DES CLICS GLOBAUX (AUDIO & RÉVÉLATION) ---
    document.addEventListener('click', (e) => {
        // 1. Gestion de l'audio
        const playBtn = e.target.closest('.play-btn');
        if (playBtn) {
            const textToRead = playBtn.getAttribute('data-text');
            if (textToRead) {
                window.speechSynthesis.cancel();
                const utterance = new SpeechSynthesisUtterance(textToRead);
                utterance.lang = 'zh-CN';
                utterance.rate = 0.85;
                window.speechSynthesis.speak(utterance);
            }
            return; // On arrête l'exécution ici pour ne pas déclencher la révélation
        }

        // 2. Gestion de la révélation du texte
        const revealable = e.target.closest('.revealable');
        if (revealable) {
            revealable.classList.toggle('revealed');
        }
    });

    // --- SIDEBAR ---
    function buildSidebar(structure) {
        const folders = Object.keys(structure).sort();
        folders.forEach(folder => {
            const folderTitle = document.createElement("div");
            folderTitle.className = "hsk-level";
            folderTitle.textContent = folder;
            
            const ulLevel = document.createElement("ul");
            ulLevel.className = "lesson-group";
            
            folderTitle.addEventListener("click", () => {
                folderTitle.classList.toggle("open");
                ulLevel.classList.toggle("open");
            });

            lessonListElement.appendChild(folderTitle);

            structure[folder].forEach(filename => {
                const liLesson = document.createElement("li");
                liLesson.className = "lesson-item";

                const lessonTitle = document.createElement("div");
                lessonTitle.className = "lesson-title";
                const num = filename.match(/\d+/)[0];
                lessonTitle.textContent = `Leçon ${num}`;

                const ulCategories = document.createElement("ul");
                ulCategories.className = "category-group";

                lessonTitle.addEventListener("click", () => {
                    lessonTitle.classList.toggle("open");
                    ulCategories.classList.toggle("open");
                });

                const categories = [
                    { id: 'dialogues', label: '💬 Dialogues' },
                    { id: 'vocab', label: '📚 Vocabulaire' },
                    { id: 'grammar', label: '🧠 Grammaire' }
                ];

                categories.forEach(cat => {
                    const liCat = document.createElement("li");
                    const aCat = document.createElement("a");
                    aCat.href = "#";
                    aCat.textContent = cat.label;

                    aCat.addEventListener("click", async (e) => {
                        e.preventDefault();
                        document.querySelectorAll(".category-group a").forEach(link => link.classList.remove("active"));
                        aCat.classList.add("active");
                        
                        contentArea.innerHTML = "<p>Chargement...</p>";
                        try {
                            const data = await fetchLessonData(`${folder}/${filename}`);
                            renderSection(data, cat.id, folder);
                        } catch (err) {
                            contentArea.innerHTML = `<p>Erreur lors du chargement des données.</p>`;
                        }
                    });

                    liCat.appendChild(aCat);
                    ulCategories.appendChild(liCat);
                });

                liLesson.appendChild(lessonTitle);
                liLesson.appendChild(ulCategories);
                ulLevel.appendChild(liLesson);
            });
            lessonListElement.appendChild(ulLevel);
        });
    }

    // --- RENDU DES LEÇONS (AVEC AUDIO) ---
    function renderSection(data, sectionType, hskLevel) {
        let html = `<h1>${hskLevel} - Leçon ${data.leçon} : ${data.titre}</h1>`;
        
        if (sectionType === 'dialogues') html += renderDialogues(data);
        else if (sectionType === 'vocab') html += renderVocab(data);
        else if (sectionType === 'grammar') html += renderGrammar(data);

        contentArea.innerHTML = html;
    }

    // Échapper les guillemets pour éviter de casser l'attribut data-text
    function escapeHTML(str) {
        return str ? str.replace(/"/g, '&quot;').replace(/'/g, '&#39;') : '';
    }

    function renderDialogues(data) {
        let html = "";
        if (!data.textes || data.textes.length === 0) return "<p>Aucun dialogue.</p>";

        data.textes.forEach(texte => {
            html += `<section><h2 class="section-title">Texte ${texte.texte_numero} (${texte.type})</h2>`;
            texte.lignes.forEach(ligne => {
                let persoHtml = ligne.personnage && ligne.personnage !== "null" ? `<div class="personnage">${ligne.personnage} :</div>` : "";
                html += `
                    <div class="dialogue-line">
                        ${persoHtml}
                        <div class="texte-content revealable">
                            <div class="chinois">${ligne.texte} <span class="play-btn" data-text="${escapeHTML(ligne.texte)}" title="Écouter">🔊</span></div>
                            <div class="pinyin">${ligne.pinyin}</div>
                            <div class="traduction">${ligne.traduction}</div>
                        </div>
                    </div>`;
            });
            html += `</section>`;
        });
        return html;
    }

    function renderVocab(data) {
        let html = "";
        let allVocab = [];
        if (data.textes) {
            data.textes.forEach(texte => { if (texte.vocabulaire) allVocab = allVocab.concat(texte.vocabulaire); });
        }
        if (allVocab.length === 0) return "<p>Aucun vocabulaire répertorié.</p>";

        html += `<section><h2 class="section-title">Vocabulaire de la leçon</h2>
                    <table><thead><tr><th>Mot</th><th>Pinyin</th><th>Nature</th><th>Traduction</th></tr></thead><tbody>`;
        
        allVocab.forEach(mot => {
            html += `<tr>
                        <td class="chinois">${mot.mot} <span class="play-btn" data-text="${escapeHTML(mot.mot)}" title="Écouter">🔊</span></td>
                        <td class="pinyin">${mot.pinyin}</td>
                        <td>${mot.nature || '-'}</td>
                        <td>${mot.traduction}</td>
                     </tr>`;
        });
        html += `</tbody></table></section>`;
        return html;
    }

    function renderGrammar(data) {
        let html = "";
        if (!data.points_de_grammaire || data.points_de_grammaire.length === 0) return "<p>Aucun point de grammaire.</p>";

        html += `<section><h2 class="section-title">Points de grammaire</h2>`;
        data.points_de_grammaire.forEach(point => {
            html += `<div class="grammar-point"><h3>${point.point}. ${point.description_globale}</h3>`;
            point.sous_points.forEach(sp => {
                html += `<div class="grammar-sub"><div class="structure">${sp.structure}</div><p>${sp.description}</p>`;
                if (sp.exemples && sp.exemples.length > 0) {
                    sp.exemples.forEach(ex => {
                        html += `<div class="example revealable">
                                    <div class="chinois">${ex.texte} <span class="play-btn" data-text="${escapeHTML(ex.texte)}" title="Écouter">🔊</span></div>
                                    <div class="pinyin">${ex.pinyin}</div>
                                    <div class="traduction">${ex.traduction}</div>
                                </div>`;
                    });
                }
                html += `</div>`;
            });
            html += `</div>`;
        });
        html += `</section>`;
        return html;
    }

    // --- OUTIL D'EXPORT VOCABULAIRE ---
    function setupExportTool() {
        document.getElementById("btn-export-vocab").addEventListener("click", () => {
            // Retirer l'état actif du menu de gauche
            document.querySelectorAll(".category-group a").forEach(link => link.classList.remove("active"));
            
            // Construire les options pour les dropdowns
            let optionsHtml = flatLessonsList.map((lesson, index) => 
                `<option value="${index}">${lesson.label}</option>`
            ).join('');

            contentArea.innerHTML = `
                <h1>⚙️ Exporter du vocabulaire</h1>
                <div class="export-ui">
                    <p>Choisissez une plage de leçons. Le vocabulaire sera généré au format texte (Markdown) prêt à être copié dans un tableau, Notion, ou une IA.</p>
                    <div class="export-controls">
                        <div>
                            <label>De :</label><br>
                            <select id="export-start">${optionsHtml}</select>
                        </div>
                        <div>
                            <label>À :</label><br>
                            <select id="export-end">${optionsHtml}</select>
                        </div>
                        <button class="btn-generate" id="run-export">Générer le tableau</button>
                    </div>
                    <textarea id="export-result" placeholder="Le résultat apparaîtra ici..."></textarea>
                    <button class="btn-copy" id="copy-export" style="display:none;">📋 Copier dans le presse-papier</button>
                </div>
            `;

            // Mettre l'option de fin sur la dernière leçon par défaut
            document.getElementById('export-end').value = flatLessonsList.length - 1;

            document.getElementById('run-export').addEventListener('click', generateExport);
            document.getElementById('copy-export').addEventListener('click', copyExport);
        });
    }

    async function generateExport() {
        const startIdx = parseInt(document.getElementById('export-start').value);
        const endIdx = parseInt(document.getElementById('export-end').value);
        const textarea = document.getElementById('export-result');
        const copyBtn = document.getElementById('copy-export');

        if (startIdx > endIdx) {
            textarea.value = "Erreur : La leçon de départ doit être avant la leçon de fin.";
            copyBtn.style.display = 'none';
            return;
        }

        textarea.value = "Génération en cours, veuillez patienter...";
        
        // Isoler la plage demandée
        const range = flatLessonsList.slice(startIdx, endIdx + 1);
        
        // Charger tous les JSON de la plage en parallèle
        const promises = range.map(lesson => fetchLessonData(lesson.path));
        const lessonsData = await Promise.all(promises);

        // Construire le tableau Markdown
        let output = "| Niveau/Leçon | Mot | Pinyin | Nature | Traduction |\n";
        output += "|---|---|---|---|---|\n";
        
        let wordCount = 0;

        lessonsData.forEach(data => {
            if (data && data.textes) {
                data.textes.forEach(texte => {
                    if (texte.vocabulaire) {
                        texte.vocabulaire.forEach(mot => {
                            output += `| L${data.leçon} | ${mot.mot} | ${mot.pinyin} | ${mot.nature || '-'} | ${mot.traduction} |\n`;
                            wordCount++;
                        });
                    }
                });
            }
        });

        if (wordCount === 0) {
            textarea.value = "Aucun vocabulaire trouvé dans cette plage.";
            copyBtn.style.display = 'none';
        } else {
            textarea.value = output;
            copyBtn.style.display = 'block';
            copyBtn.textContent = `📋 Copier ${wordCount} mots`;
        }
    }

    function copyExport() {
        const textarea = document.getElementById('export-result');
        navigator.clipboard.writeText(textarea.value).then(() => {
            const copyBtn = document.getElementById('copy-export');
            const originalText = copyBtn.textContent;
            copyBtn.textContent = "✅ Copié !";
            setTimeout(() => copyBtn.textContent = originalText, 2000);
        }).catch(err => {
            alert("Erreur lors de la copie : " + err);
        });
    }

    init();
});