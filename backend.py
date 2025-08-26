from flask import Flask, request, jsonify, Response
import json
import requests
import google.generativeai as genai
import os
import sys
from urllib.parse import urljoin, urlparse
import time
import threading

app = Flask(__name__)

def normalize_base_url(base_url):
    """Ensure base URL ends with /v1"""
    if not base_url.endswith('/v1'):
        if not base_url.endswith('/'):
            base_url += '/'
        base_url += 'v1'
    return base_url

def configure_gemini(api_key):
    """Configure Gemini API"""
    try:
        genai.configure(api_key=api_key)
        return True
    except Exception as e:
        print(f"Error configuring Gemini: {e}")
        return False

@app.route('/ping', methods=['GET'])
def ping():
    return jsonify({"status": "ok", "message": "Backend is running"})

@app.route('/models', methods=['POST'])
def get_models():
    try:
        data = request.json
        provider = data.get('provider')
        settings = data.get('settings', {})
        
        if provider == 'lmstudio':
            base_url = normalize_base_url(settings.get('baseUrl', 'http://127.0.0.1:1234'))
            models_url = f"{base_url}/models"
            
            response = requests.get(models_url, timeout=10)
            if response.status_code == 200:
                models_data = response.json()
                models = models_data.get('data', [])
                return jsonify({
                    "success": True,
                    "models": [model['id'] for model in models] if models else []
                })
            else:
                return jsonify({
                    "success": False,
                    "error": f"Failed to fetch models: HTTP {response.status_code}"
                })
        
        elif provider == 'gemini':
            api_key = settings.get('apiKey')
            if not api_key:
                return jsonify({
                    "success": False,
                    "error": "API key is required for Gemini"
                })
            
            configure_gemini(api_key)
            
            try:
                models = genai.list_models()
                model_list = []
                for model in models:
                    if 'generateContent' in model.supported_generation_methods:
                        model_list.append({
                            "id": model.name,
                            "name": model.display_name or model.name
                        })
                
                return jsonify({
                    "success": True,
                    "models": model_list
                })
            except Exception as e:
                return jsonify({
                    "success": False,
                    "error": f"Failed to list Gemini models: {str(e)}"
                })
        
        else:
            return jsonify({
                "success": False,
                "error": f"Unknown provider: {provider}"
            })
    
    except Exception as e:
        return jsonify({
            "success": False,
            "error": str(e)
        })

@app.route('/generate', methods=['POST'])
def generate():
    try:
        data = request.json
        message = data.get('message', '')
        provider = data.get('provider')
        settings = data.get('settings', {})
        stream = data.get('stream', False)
        
        if provider == 'lmstudio':
            return generate_lmstudio(message, settings, stream)
        elif provider == 'gemini':
            return generate_gemini(message, settings, stream)
        else:
            return jsonify({"error": f"Unknown provider: {provider}"}), 400
    
    except Exception as e:
        return jsonify({"error": str(e)}), 500

def generate_lmstudio(message, settings, stream):
    try:
        base_url = normalize_base_url(settings.get('baseUrl', 'http://127.0.0.1:1234'))
        model = settings.get('model', '')
        
        if not model:
            return jsonify({"error": "Model is required"}), 400
        
        chat_url = f"{base_url}/chat/completions"
        
        payload = {
            "model": model,
            "messages": [{"role": "user", "content": message}],
            "temperature": 0.7,
            "stream": stream
        }
        
        response = requests.post(
            chat_url,
            json=payload,
            stream=stream,
            timeout=120 if stream else 60
        )
        
        if not response.ok:
            return jsonify({"error": f"LM Studio API error: {response.status_code}"}), 500
        
        if stream:
            return Response(
                stream_lmstudio_response(response),
                mimetype='text/plain',
                headers={'Cache-Control': 'no-cache'}
            )
        else:
            result = response.json()
            content = result['choices'][0]['message']['content']
            return Response(
                f"data: {json.dumps({'content': content})}\ndata: [DONE]\n",
                mimetype='text/plain'
            )
    
    except Exception as e:
        return jsonify({"error": f"LM Studio generation failed: {str(e)}"}), 500

def stream_lmstudio_response(response):
    try:
        for line in response.iter_lines(decode_unicode=True):
            if line:
                if line.startswith('data: '):
                    data_str = line[6:]
                    if data_str == '[DONE]':
                        yield "data: [DONE]\n"
                        break
                    
                    try:
                        data = json.loads(data_str)
                        if 'choices' in data and data['choices']:
                            delta = data['choices'][0].get('delta', {})
                            if 'content' in delta:
                                yield f"data: {json.dumps({'content': delta['content']})}\n"
                    except json.JSONDecodeError:
                        continue
    except Exception as e:
        yield f"data: {json.dumps({'error': str(e)})}\n"

def generate_gemini(message, settings, stream):
    try:
        api_key = settings.get('apiKey')
        model_name = settings.get('model', 'gemini-1.5-flash')
        
        if not api_key:
            return jsonify({"error": "API key is required for Gemini"}), 400
        
        configure_gemini(api_key)
        
        model = genai.GenerativeModel(model_name)
        
        if stream:
            return Response(
                stream_gemini_response(model, message),
                mimetype='text/plain',
                headers={'Cache-Control': 'no-cache'}
            )
        else:
            response = model.generate_content(message)
            content = response.text
            return Response(
                f"data: {json.dumps({'content': content})}\ndata: [DONE]\n",
                mimetype='text/plain'
            )
    
    except Exception as e:
        return jsonify({"error": f"Gemini generation failed: {str(e)}"}), 500

def stream_gemini_response(model, message):
    try:
        response = model.generate_content(message, stream=True)
        for chunk in response:
            if chunk.text:
                yield f"data: {json.dumps({'content': chunk.text})}\n"
        yield "data: [DONE]\n"
    except Exception as e:
        yield f"data: {json.dumps({'error': str(e)})}\n"

if __name__ == '__main__':
    port = 8765
    print(f"Starting Flask server on port {port}...")
    print("Flask development server is running")
    
    # Flush stdout to ensure Electron sees the startup message
    sys.stdout.flush()
    
    app.run(
        host='127.0.0.1',
        port=port,
        debug=False,
        use_reloader=False,
        threaded=True
    )
