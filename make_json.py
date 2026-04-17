import os
import re
import json
import argparse
from tqdm import tqdm
from google import genai

def call_gemini_api(client, prompt_text, markdown_content):
    """Appelle l'API Gemini avec le nouveau SDK google-genai."""
    combined_prompt = f"{prompt_text}\n\n--- CONTENU DES PAGES MD ---\n{markdown_content}"
    
    try:
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=combined_prompt
        )
        return response.text
    except Exception as e:
        print(f"Erreur lors de l'appel API : {e}")
        return None

def process_hsk_directory(dossier_hsk, taille_bloc=5):
    # Initialisation du client (récupère GEMINI_API_KEY dans l'env)
    client = genai.Client()
    # 1. Lister et trier les fichiers md
    try:
        fichiers = [f for f in os.listdir(dossier_hsk) if f.endswith('.md')]
        fichiers.sort(key=lambda f: int(re.search(r'\d+', f).group()) if re.search(r'\d+', f) else 0)
    except FileNotFoundError:
        print(f"Erreur : Le dossier {dossier_hsk} n'existe pas.")
        return

    recent_lesson_json = None
    
    # 2. Parcourir par blocs de 5 pages
    # use tqdm for progress bar
    for i in tqdm(range(0, len(fichiers), taille_bloc), desc="Traitement des blocs de pages"):
        bloc_fichiers = fichiers[i:i + taille_bloc]
        contenu_markdown = ""
        
        for nom_f in bloc_fichiers:
            with open(os.path.join(dossier_hsk, nom_f), 'r', encoding='utf-8') as f:
                contenu_markdown += f"\n\n--- PAGE {nom_f} ---\n\n" + f.read()

        print(f"\nTraitement du bloc : {bloc_fichiers}")

        # 3. Préparer le prompt
        prompt_instruction = f"""Tu es un expert en extraction de données HSK. Je vais te donner 5 pages de résultat OCR au format Markdown.

TA MISSION :
Extraire les textes d'étude (dialogues/monologues) avec leur vocabulaire, et les points de grammaire (avec sous-points et exemples). Tu dois corriger l'OCR en fonction du contexte et fournir le pinyin exact ainsi qu'une traduction française pour tout texte chinois. 
N'invente JAMAIS d'informations qui ne sont pas dans les pages Markdown fournies.

CONTEXTE ACTUEL :
Voici le JSON de la dernière leçon en cours de traitement. 
```json
{json.dumps(recent_lesson_json, ensure_ascii=False) if recent_lesson_json else "Aucune leçon en cours (début du livre)."}
```

RÈGLES DE MISE À JOUR :
- Si les pages Markdown contiennent la suite de la leçon du CONTEXTE ACTUEL, tu dois prendre ce JSON, lui AJOUTER les nouvelles informations extraites, et renvoyer le JSON COMPLÉTÉ en entier.
- Si les pages Markdown introduisent une NOUVELLE leçon, tu dois créer un nouveau JSON à partir de zéro.
- S'il n'y a aucune information utile (que des exercices, des images, etc.), ne renvoie rien.

FORMAT DE SORTIE STRICT :
Tu dois impérativement utiliser le format suivant. S'il y a plusieurs leçons dans ces 5 pages, liste-les l'une à la suite de l'autre selon ce format :

**Leçon <n°>** : 
```json
{{
  "leçon": <n°>,
  "titre": "<titre de la leçon>",
  "textes": [
    {{
      "texte_numero": <n°>,
      "type": "<'dialogue' ou 'monologue'>",
      "lignes": [
        {{
          "personnage": "<Nom, A, B, ou null>",
          "texte": "<chinois>",
          "traduction": "<français>",
          "pinyin": "<pinyin>"
        }}
      ],
      "vocabulaire": [
        {{
          "mot": "<chinois>",
          "traduction": "<français>",
          "pinyin": "<pinyin>",
          "nature": "<nature>"
        }}
      ]
    }}
  ],
  "points_de_grammaire": [
    {{
      "point": <n°>,
      "description_globale": "<description en français>",
      "sous_points": [
        {{
          "structure": "<formule ou cas abordé>",
          "description": "<explication en français>",
          "exemples": [
            {{
              "texte": "<chinois>",
              "traduction": "<français>",
              "pinyin": "<pinyin>"
            }}
          ]
        }}
      ]
    }}
  ]
}}
```"""

        # 4. Appel à l'IA
        reponse_brute = call_gemini_api(client, prompt_instruction, contenu_markdown)
        
        if not reponse_brute:
            continue

        # 5. Parsing de la réponse avec une Regex ciblant exactement ton format
        # On cherche "**Leçon X** :" suivi de "```json ... ```"
        pattern = re.compile(r'\*\*Leçon\s+(\d+)\s*\*\*\s*:\s*```json\n(.*?)\n```', re.DOTALL | re.IGNORECASE)
        matches = pattern.finditer(reponse_brute)

        for match in matches:
            num_lecon = match.group(1)
            contenu_json_str = match.group(2).strip()

            try:
                # Validation du JSON
                lecon_data = json.loads(contenu_json_str)
                
                # Mise à jour de la mémoire du script
                recent_lesson_json = lecon_data
                
                # Écriture dans le fichier
                nom_fichier_sortie = os.path.join(dossier_hsk, f"leçon_{num_lecon}.json")
                with open(nom_fichier_sortie, 'w', encoding='utf-8') as f_out:
                    json.dump(lecon_data, f_out, ensure_ascii=False, indent=2)
                
                print(f"-> leçon_{num_lecon}.json mis à jour avec succès.")
            except json.JSONDecodeError as e:
                print(f"Erreur de syntaxe JSON pour la leçon {num_lecon} dans ce bloc : {e}")
                # En cas d'erreur de parsing, recent_lesson_json n'est pas mis à jour
                # pour éviter de corrompre la mémoire lors de la prochaine boucle.

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Extrait le contenu HSK de fichiers Markdown.")
    parser.add_argument("dossier_hsk", help="Chemin vers le dossier contenant les fichiers page_X.md")
    args = parser.parse_args()
    
    # Nettoyage de l'argument (au cas où il y a un slash final)
    dossier = args.dossier_hsk.rstrip('/\\')
    process_hsk_directory(dossier)