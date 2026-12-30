"""
P6.9 image preprocessing for Tesseract OCR.
Preprocesses CAC sieve report images to improve OCR accuracy.
"""
import sys
import os
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

def preprocess(input_path, output_path):
    img = Image.open(input_path)
    # Convert to grayscale
    img = img.convert("L")
    # Enhance contrast
    enhancer = ImageEnhance.Contrast(img)
    img = enhancer.enhance(2.0)
    # Enhance sharpness
    enhancer = ImageEnhance.Sharpness(img)
    img = enhancer.enhance(1.5)
    # Skip binarization - keep grayscale with enhanced contrast
    pass
    # Ensure output directory exists
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    # Save
    img.save(output_path, "PNG")
    print(f"Preprocessed: {input_path} -> {output_path} ({img.size[0]}x{img.size[1]})")

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python p69-preprocess-ocr.py <input.png> <output.png>")
        sys.exit(1)
    preprocess(sys.argv[1], sys.argv[2])
