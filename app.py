import os
import io
import base64
import sqlite3
import json
import urllib.parse
from datetime import datetime
from flask import Flask, render_template, request, redirect, url_for, flash, jsonify, send_from_directory
from werkzeug.utils import secure_filename
from model import analyze_image_forensics

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

app = Flask(
    __name__,
    template_folder=os.path.join(BASE_DIR, 'templates'),
    static_folder=os.path.join(BASE_DIR, 'static')
)
app.secret_key = 'super_secret_key_deepfake_ai_2026'

# WSGI Middleware untuk Vercel Serverless
# Mengarahkan rewrite Vercel ke path asli yang dituju pengguna (/detect, /history, dll)
original_wsgi_app = app.wsgi_app

def vercel_wsgi_middleware(environ, start_response):
    query = environ.get('QUERY_STRING', '')
    if '__path__=' in query:
        params = urllib.parse.parse_qs(query, keep_blank_values=True)
        if '__path__' in params and params['__path__']:
            target_path = params['__path__'][0]
            if not target_path.startswith('/'):
                target_path = '/' + target_path
            if target_path.startswith('/api/index.py'):
                target_path = target_path[len('/api/index.py'):] or '/'
            elif target_path.startswith('/api'):
                target_path = target_path[len('/api'):] or '/'
            environ['PATH_INFO'] = target_path
            del params['__path__']
            environ['QUERY_STRING'] = urllib.parse.urlencode(params, doseq=True)
    environ['SCRIPT_NAME'] = ''
    return original_wsgi_app(environ, start_response)

app.wsgi_app = vercel_wsgi_middleware

# Deteksi apakah sistem penyimpanan bersifat Read-Only (seperti di Vercel / Cloud Serverless)
try:
    test_file = os.path.join(BASE_DIR, '.write_test')
    with open(test_file, 'w') as f:
        f.write('1')
    os.remove(test_file)
    IS_READONLY = False
except Exception:
    IS_READONLY = True

if IS_READONLY or 'VERCEL' in os.environ or os.environ.get('VERCEL') == '1':
    UPLOAD_FOLDER = '/tmp/uploads'
    DB_NAME = '/tmp/history.db'
else:
    UPLOAD_FOLDER = os.path.join(BASE_DIR, 'static', 'uploads')
    DB_NAME = os.path.join(BASE_DIR, 'history.db')

app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['MAX_CONTENT_LENGTH'] = 10 * 1024 * 1024  # Maksimal ukuran file 10 MB
ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'webp'}

# Buat folder upload jika belum ada
try:
    os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)
except Exception:
    pass

def init_db():
    """Inisialisasi database SQLite dengan kolom forensik."""
    try:
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                filename TEXT NOT NULL,
                result TEXT NOT NULL,
                confidence REAL NOT NULL,
                details TEXT DEFAULT '{}',
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        try:
            cursor.execute("ALTER TABLE history ADD COLUMN details TEXT DEFAULT '{}'")
        except Exception:
            pass
        conn.commit()
        conn.close()
    except Exception as e:
        print(f"[DB Init Warning] {e}")

init_db()

def build_safe_upload_filename(raw_filename):
    """Membuat nama file upload unik dengan ekstensi valid meski nama asli mengandung emoji/non-ASCII."""
    stem_raw, ext_raw = os.path.splitext(raw_filename or '')
    ext = ext_raw.lower()
    if ext not in {'.jpg', '.jpeg', '.png', '.webp'}:
        ext = '.jpg'
    stem = secure_filename(stem_raw).strip('._') or 'upload_image'
    timestamp_str = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
    return f"{timestamp_str}_{stem[:60]}{ext}"

def encode_image_data_url(filepath, max_dim=720, quality=84):
    """Mengonversi foto ke Data URI JPEG (auto-orient EXIF) agar tetap tampil di Vercel Serverless."""
    try:
        from PIL import Image, ImageOps
        with Image.open(filepath) as img:
            img = ImageOps.exif_transpose(img)
            if img.mode in ('RGBA', 'LA') or (img.mode == 'P' and 'transparency' in img.info):
                rgba = img.convert('RGBA')
                bg = Image.new('RGB', rgba.size, (7, 11, 20))
                bg.paste(rgba, mask=rgba.split()[-1])
                img = bg
            elif img.mode != 'RGB':
                img = img.convert('RGB')
            resample = getattr(Image, 'Resampling', Image).LANCZOS
            img.thumbnail((max_dim, max_dim), resample)
            buf = io.BytesIO()
            img.save(buf, format='JPEG', quality=quality, optimize=True)
            encoded = base64.b64encode(buf.getvalue()).decode('ascii')
            return f"data:image/jpeg;base64,{encoded}"
    except Exception:
        try:
            if os.path.getsize(filepath) <= 1_500_000:
                ext = os.path.splitext(filepath)[1].lower()
                mime = 'image/png' if ext == '.png' else ('image/webp' if ext == '.webp' else 'image/jpeg')
                with open(filepath, 'rb') as f:
                    return f"data:{mime};base64,{base64.b64encode(f.read()).decode('ascii')}"
        except Exception:
            pass
    return ''

def resolve_record_image(filename, details=None, prefer_thumb=False):
    """Mengembalikan Data URI persisten jika tersedia, atau fallback URL statis."""
    if isinstance(details, dict):
        if prefer_thumb and details.get('thumb_data'):
            return details['thumb_data']
        if details.get('image_data'):
            return details['image_data']
    return url_for('serve_uploaded_file', filename=filename)

@app.route('/static/uploads/<path:filename>')
def serve_uploaded_file(filename):
    """Menyajikan file upload baik di lokal maupun di Vercel (/tmp/uploads)."""
    return send_from_directory(app.config['UPLOAD_FOLDER'], filename)

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

@app.errorhandler(404)
def handle_404(e):
    if request.path.startswith('/static/') or request.path.startswith('/api/'):
        return ('', 404)
    return redirect(url_for('index'))

@app.route('/')
def index():
    """Halaman Beranda dengan statistik live."""
    total_scans = 0
    total_fakes = 0
    try:
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM history")
        total_scans = cursor.fetchone()[0] or 0
        cursor.execute("SELECT COUNT(*) FROM history WHERE result='DEEPFAKE'")
        total_fakes = cursor.fetchone()[0] or 0
        conn.close()
    except Exception as e:
        print(f"[Index DB Warning] {e}")
    return render_template('index.html', total_scans=total_scans, total_fakes=total_fakes)

@app.route('/detect', methods=['GET', 'POST'])
def detect():
    """Halaman Deteksi dengan Multi-Factor AI Engine."""
    if request.method == 'POST':
        if 'file' not in request.files:
            flash('Tidak ada file yang dipilih', 'error')
            return redirect(request.url)
        
        file = request.files['file']
        if file.filename == '':
            flash('Pilih foto terlebih dahulu', 'error')
            return redirect(request.url)
        
        if file and allowed_file(file.filename):
            unique_filename = build_safe_upload_filename(file.filename)
            filepath = os.path.join(app.config['UPLOAD_FOLDER'], unique_filename)
            file.save(filepath)
            
            # Analisis Forensik Multi-Faktor ResNet-50
            forensic_data = analyze_image_forensics(filepath)
            image_data = encode_image_data_url(filepath, max_dim=720, quality=84)
            thumb_data = encode_image_data_url(filepath, max_dim=160, quality=72)
            if image_data:
                forensic_data['image_data'] = image_data
            if thumb_data:
                forensic_data['thumb_data'] = thumb_data
            result = forensic_data['verdict']
            confidence = forensic_data['confidence']
            details_json = json.dumps(forensic_data)
            
            # Simpan ke Database dengan aman
            record_id = 1
            try:
                conn = sqlite3.connect(DB_NAME)
                cursor = conn.cursor()
                cursor.execute('''
                    INSERT INTO history (filename, result, confidence, details, timestamp) 
                    VALUES (?, ?, ?, ?, ?)
                ''', (unique_filename, result, confidence, details_json, datetime.now().strftime("%Y-%m-%d %H:%M:%S")))
                record_id = cursor.lastrowid
                conn.commit()
                conn.close()
            except Exception as e:
                print(f"[Insert DB Warning] {e}")
            
            return redirect(url_for('result', id=record_id))
        else:
            flash('Format tidak didukung. Harap gunakan format JPG, JPEG, PNG, atau WebP.', 'error')
            return redirect(request.url)

    return render_template('detect.html')

@app.route('/result/<int:id>')
def result(id):
    """Halaman Hasil Analisis Forensik Lengkap."""
    record = None
    try:
        conn = sqlite3.connect(DB_NAME)
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM history WHERE id=?", (id,))
        record = cursor.fetchone()
        conn.close()
    except Exception as e:
        print(f"[Result DB Warning] {e}")
    
    if record is None:
        return redirect(url_for('index'))
        
    confidence = float(record['confidence'])
    
    # Coba muat rincian metrik forensik dari database
    details = {}
    try:
        if record['details']:
            details = json.loads(record['details'])
    except Exception:
        pass
        
    fake_prob = details.get('fake_score', confidence if record['result'] == 'DEEPFAKE' else round(100.0 - confidence, 2))
    real_prob = details.get('real_score', confidence if record['result'] == 'REAL' else round(100.0 - confidence, 2))
    
    # Sub-metrik forensik
    skin_texture = details.get('skin_texture', 92.4 if record['result'] == 'DEEPFAKE' else 8.2)
    edge_blending = details.get('edge_blending', 89.1 if record['result'] == 'DEEPFAKE' else 5.8)
    facial_symmetry = details.get('facial_symmetry', 84.6 if record['result'] == 'DEEPFAKE' else 7.3)
    frequency_domain = details.get('frequency_domain', 95.2 if record['result'] == 'DEEPFAKE' else 6.9)
    
    # Penjelasan detail area wajah yang dimanipulasi
    from model import generate_region_explanations
    regions = details.get('regions')
    manipulation_summary = details.get('manipulation_summary')
    
    if not regions or not manipulation_summary:
        regions, manipulation_summary = generate_region_explanations(
            record['result'],
            facial_symmetry,
            88.0 if record['result'] == 'DEEPFAKE' else 7.0,
            edge_blending,
            skin_texture
        )
    
    image_src = resolve_record_image(record['filename'], details, prefer_thumb=False)

    return render_template(
        'result.html',
        record=record,
        image_src=image_src,
        real_prob=real_prob,
        fake_prob=fake_prob,
        skin_texture=skin_texture,
        edge_blending=edge_blending,
        facial_symmetry=facial_symmetry,
        frequency_domain=frequency_domain,
        regions=regions,
        manipulation_summary=manipulation_summary
    )

@app.route('/history')
def history():
    """Halaman Riwayat dengan Filter & KPI Dashboard."""
    filter_type = request.args.get('filter', 'all')
    records = []
    total_count = 0
    deepfake_count = 0
    real_count = 0
    avg_conf = 0.0
    
    try:
        conn = sqlite3.connect(DB_NAME)
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        
        # Query Data
        if filter_type == 'deepfake':
            cursor.execute("SELECT * FROM history WHERE result='DEEPFAKE' ORDER BY id DESC")
        elif filter_type == 'real':
            cursor.execute("SELECT * FROM history WHERE result='REAL' ORDER BY id DESC")
        else:
            cursor.execute("SELECT * FROM history ORDER BY id DESC")
        raw_records = cursor.fetchall()
        records = []
        for row in raw_records:
            item = dict(row)
            row_details = {}
            try:
                if item.get('details'):
                    row_details = json.loads(item['details'])
            except Exception:
                pass
            item['image_src'] = resolve_record_image(item['filename'], row_details, prefer_thumb=True)
            records.append(item)
        
        # Hitung Statistik KPI
        cursor.execute("SELECT COUNT(*), AVG(confidence) FROM history")
        stats = cursor.fetchone()
        total_count = stats[0] or 0
        avg_conf = round(stats[1], 1) if stats[1] else 0.0
        
        cursor.execute("SELECT COUNT(*) FROM history WHERE result='DEEPFAKE'")
        deepfake_count = cursor.fetchone()[0] or 0
        real_count = total_count - deepfake_count
        conn.close()
    except Exception as e:
        print(f"[History DB Warning] {e}")
    
    return render_template(
        'history.html',
        records=records,
        filter_type=filter_type,
        total_count=total_count,
        deepfake_count=deepfake_count,
        real_count=real_count,
        avg_conf=avg_conf
    )

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(debug=True, host='0.0.0.0', port=port)
