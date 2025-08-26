import pytest
import json
from unittest.mock import patch, Mock
import sys
import os

# Add the current directory to the path so we can import backend
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from backend import app, normalize_base_url

@pytest.fixture
def client():
    app.config['TESTING'] = True
    with app.test_client() as client:
        yield client

def test_ping(client):
    """Test the ping endpoint"""
    response = client.get('/ping')
    assert response.status_code == 200
    data = json.loads(response.data)
    assert data['status'] == 'ok'
    assert 'message' in data

def test_normalize_base_url():
    """Test URL normalization"""
    assert normalize_base_url('http://127.0.0.1:1234') == 'http://127.0.0.1:1234/v1'
    assert normalize_base_url('http://127.0.0.1:1234/') == 'http://127.0.0.1:1234/v1'
    assert normalize_base_url('http://127.0.0.1:1234/v1') == 'http://127.0.0.1:1234/v1'

@patch('backend.requests.get')
def test_lmstudio_models_success(mock_get, client):
    """Test successful LM Studio model listing"""
    mock_response = Mock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        'data': [
            {'id': 'model1', 'name': 'Test Model 1'},
            {'id': 'model2', 'name': 'Test Model 2'}
        ]
    }
    mock_get.return_value = mock_response
    
    response = client.post('/models', 
                          json={
                              'provider': 'lmstudio',
                              'settings': {'baseUrl': 'http://127.0.0.1:1234'}
                          })
    
    assert response.status_code == 200
    data = json.loads(response.data)
    assert data['success'] is True
    assert len(data['models']) == 2
    assert 'model1' in data['models']
    assert 'model2' in data['models']

@patch('backend.requests.get')
def test_lmstudio_models_failure(mock_get, client):
    """Test LM Studio model listing failure"""
    mock_response = Mock()
    mock_response.status_code = 500
    mock_get.return_value = mock_response
    
    response = client.post('/models',
                          json={
                              'provider': 'lmstudio',
                              'settings': {'baseUrl': 'http://127.0.0.1:1234'}
                          })
    
    assert response.status_code == 200
    data = json.loads(response.data)
    assert data['success'] is False
    assert 'error' in data

@patch('backend.genai.configure')
@patch('backend.genai.list_models')
def test_gemini_models_success(mock_list_models, mock_configure, client):
    """Test successful Gemini model listing"""
    mock_model = Mock()
    mock_model.name = 'gemini-1.5-flash'
    mock_model.display_name = 'Gemini 1.5 Flash'
    mock_model.supported_generation_methods = ['generateContent']
    
    mock_list_models.return_value = [mock_model]
    
    response = client.post('/models',
                          json={
                              'provider': 'gemini',
                              'settings': {'apiKey': 'test-key'}
                          })
    
    assert response.status_code == 200
    data = json.loads(response.data)
    assert data['success'] is True
    assert len(data['models']) == 1
    assert data['models'][0]['id'] == 'gemini-1.5-flash'

def test_gemini_models_no_api_key(client):
    """Test Gemini model listing without API key"""
    response = client.post('/models',
                          json={
                              'provider': 'gemini',
                              'settings': {}
                          })
    
    assert response.status_code == 200
    data = json.loads(response.data)
    assert data['success'] is False
    assert 'API key is required' in data['error']

@patch('backend.requests.post')
def test_lmstudio_generate_non_stream(mock_post, client):
    """Test LM Studio non-streaming generation"""
    mock_response = Mock()
    mock_response.ok = True
    mock_response.json.return_value = {
        'choices': [{'message': {'content': 'Test response'}}]
    }
    mock_post.return_value = mock_response
    
    response = client.post('/generate',
                          json={
                              'message': 'Test message',
                              'provider': 'lmstudio',
                              'settings': {
                                  'baseUrl': 'http://127.0.0.1:1234',
                                  'model': 'test-model'
                              },
                              'stream': False
                          })
    
    assert response.status_code == 200
    assert 'Test response' in response.data.decode()

@patch('backend.genai.configure')
@patch('backend.genai.GenerativeModel')
def test_gemini_generate_non_stream(mock_model_class, mock_configure, client):
    """Test Gemini non-streaming generation"""
    mock_model = Mock()
    mock_response = Mock()
    mock_response.text = 'Test Gemini response'
    mock_model.generate_content.return_value = mock_response
    mock_model_class.return_value = mock_model
    
    response = client.post('/generate',
                          json={
                              'message': 'Test message',
                              'provider': 'gemini',
                              'settings': {
                                  'apiKey': 'test-key',
                                  'model': 'gemini-1.5-flash'
                              },
                              'stream': False
                          })
    
    assert response.status_code == 200
    assert 'Test Gemini response' in response.data.decode()

def test_generate_unknown_provider(client):
    """Test generation with unknown provider"""
    response = client.post('/generate',
                          json={
                              'message': 'Test message',
                              'provider': 'unknown',
                              'settings': {}
                          })
    
    assert response.status_code == 400
    data = json.loads(response.data)
    assert 'Unknown provider' in data['error']

def test_lmstudio_generate_no_model(client):
    """Test LM Studio generation without model"""
    response = client.post('/generate',
                          json={
                              'message': 'Test message',
                              'provider': 'lmstudio',
                              'settings': {'baseUrl': 'http://127.0.0.1:1234'},
                              'stream': False
                          })
    
    assert response.status_code == 400
    data = json.loads(response.data)
    assert 'Model is required' in data['error']

if __name__ == '__main__':
    pytest.main(['-v', __file__])
