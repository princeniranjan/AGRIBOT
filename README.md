# 🌱 AgriBot - Plant Disease Detection & Farming Assistant

A Flask-based web application that combines plant disease detection using machine learning with an AI-powered farming assistant chatbot.

## ✨ Features

- **Plant Disease Detection**: Upload images to detect diseases in plants (Tomato, Potato, Pepper)
- **AI Farming Assistant**: Chat with an AI assistant for farming advice using Groq's LLM
- **Web Interface**: User-friendly web interface for easy interaction
- **Session Management**: Maintains conversation context for better assistance

## 🚀 Quick Start

### Prerequisites

- Python 3.8 or higher
- pip (Python package installer)

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/YOUR_USERNAME/agribot.git
   cd agribot
   ```

2. **Create a virtual environment**
   ```bash
   python -m venv venv
   
   # On Windows
   venv\Scripts\activate
   
   # On macOS/Linux
   source venv/bin/activate
   ```

3. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

4. **Set up your Groq API key**
   
   Get your API key from [Groq Console](https://console.groq.com/)
   
   **Option A: Environment Variable (Recommended)**
   ```bash
   # On Windows
   set GROQ_API_KEY=your_api_key_here
   
   # On macOS/Linux
   export GROQ_API_KEY=your_api_key_here
   ```
   
   **Option B: Direct in app.py (Not recommended for production)**
   Replace the placeholder in `app.py` with your actual API key.

5. **Run the application**
   ```bash
   python app.py
   ```

6. **Open your browser**
   Navigate to `http://localhost:5000`

## 📁 Project Structure

```
agribot/
├── app.py                 # Main Flask application
├── chatbot_api.py         # Chatbot API endpoints
├── best_model.keras       # Trained plant disease model
├── class_names.txt        # Plant disease class labels
├── data/                  # Plant disease dataset
├── static/                # CSS and JavaScript files
├── templates/             # HTML templates
├── requirements.txt       # Python dependencies
└── README.md             # This file
```

## 🔧 Configuration

### Environment Variables

- `GROQ_API_KEY`: Your Groq API key for the AI chatbot functionality

### Model Files

The application uses pre-trained models for plant disease detection:
- `best_model.keras`: Main disease detection model
- `plant_disease_model_final.keras`: Alternative model

## 📱 Usage

### Plant Disease Detection

1. Open the web interface
2. Upload an image of a plant leaf
3. Get instant disease detection results

### AI Farming Assistant

1. Start a new chat session
2. Ask questions about:
   - Crop planning
   - Pest management
   - Irrigation techniques
   - Soil health
   - Weather considerations

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- PlantVillage dataset for plant disease images
- Groq for AI language model capabilities
- Flask framework for web development

## 📞 Support

If you encounter any issues or have questions:
1. Check the [Issues](https://github.com/YOUR_USERNAME/agribot/issues) page
2. Create a new issue with detailed description
3. Contact the maintainers

## 🔮 Future Enhancements

- [ ] Mobile app version
- [ ] More plant species support
- [ ] Real-time weather integration
- [ ] Community forum for farmers
- [ ] Multi-language support

---

**Made with ❤️ for the farming community**
