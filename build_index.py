import os
import json
import re

base_dir = "."
index = {}

# Parcourir tous les dossiers qui commencent par "HSK"
for folder in os.listdir(base_dir):
    if os.path.isdir(folder) and folder.startswith("HSK"):
        files = [f for f in os.listdir(folder) if f.endswith(".json")]
        
        # Trier les fichiers par numéro de leçon
        files.sort(key=lambda x: int(re.search(r'\d+', x).group()) if re.search(r'\d+', x) else 0)
        
        if files:
            index[folder] = files

# Sauvegarder la structure dans un fichier
with open("index.json", "w", encoding="utf-8") as f:
    json.dump(index, f, ensure_ascii=False, indent=2)

print("Fichier index.json généré avec succès !")