import os
import time
import shutil
import argparse
from pathlib import Path
from pypdf import PdfReader, PdfWriter
from mistralai.client import Mistral
from tqdm import tqdm

def split_pdf(input_path, chunk_size=5):
    reader = PdfReader(input_path)
    total_pages = len(reader.pages)
    chunks = []
    temp_dir = Path(f"temp_chunks_{Path(input_path).stem}")
    temp_dir.mkdir(exist_ok=True)

    for i in range(0, total_pages, chunk_size):
        writer = PdfWriter()
        end_page = min(i + chunk_size, total_pages)
        for page_num in range(i, end_page):
            writer.add_page(reader.pages[page_num])
        
        chunk_filename = temp_dir / f"chunk_{i}.pdf"
        with open(chunk_filename, "wb") as f:
            writer.write(f)
        chunks.append((chunk_filename, i, end_page))
        
    return chunks, temp_dir, total_pages

def process_hsk_project(pdf_path, chunk_size=5):
    api_key = os.environ.get("MISTRAL_API_KEY")
    if not api_key:
        print("Erreur: MISTRAL_API_KEY non definie.")
        return
        
    client = Mistral(api_key=api_key)
    input_path = Path(pdf_path)
    final_output_dir = input_path.parent / input_path.stem
    final_output_dir.mkdir(exist_ok=True)

    chunks_data, temp_dir, total_pages = split_pdf(pdf_path, chunk_size)

    with tqdm(total=total_pages, desc="Progression OCR") as pbar:
        try:
            for chunk_path, start_index, end_index in chunks_data:
                # Verification si toutes les pages du chunk existent deja
                pages_to_do = []
                for idx in range(start_index, end_index):
                    if not (final_output_dir / f"page_{idx + 1}.md").exists():
                        pages_to_do.append(idx)
                
                if not pages_to_do:
                    pbar.update(end_index - start_index)
                    continue

                try:
                    with open(chunk_path, "rb") as f:
                        uploaded_pdf = client.files.upload(
                            file={"file_name": chunk_path.name, "content": f},
                            purpose="ocr"
                        )

                    # Attente pour eviter l'erreur 404 (file not found)
                    retries = 5
                    signed_url = None
                    while retries > 0:
                        try:
                            signed_url = client.files.get_signed_url(file_id=uploaded_pdf.id)
                            break
                        except:
                            retries -= 1
                            time.sleep(2)

                    if not signed_url:
                        client.files.delete(file_id=uploaded_pdf.id)
                        continue

                    ocr_response = client.ocr.process(
                        model="mistral-ocr-latest",
                        document={"type": "document_url", "document_url": signed_url.url},
                        table_format="markdown"
                    )

                    for page in ocr_response.pages:
                        global_page_num = start_index + page.index + 1
                        filename = f"page_{global_page_num}.md"
                        with open(final_output_dir / filename, "w", encoding="utf-8") as f:
                            f.write(page.markdown)

                    client.files.delete(file_id=uploaded_pdf.id)
                    pbar.update(end_index - start_index)
                    time.sleep(1)

                except Exception as e:
                    print(f"\nErreur sur le chunk {start_index}-{end_index}: {e}")
                    continue

        finally:
            if temp_dir.exists():
                shutil.rmtree(temp_dir)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("input_file")
    parser.add_argument("--chunk_size", type=int, default=5)
    args = parser.parse_args()

    process_hsk_project(args.input_file, args.chunk_size)