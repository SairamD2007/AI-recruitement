from flask import Flask, request, jsonify
from flask_cors import CORS
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

app = Flask(__name__)
CORS(app)

SENDER_EMAIL = "your_email@gmail.com"  
SENDER_APP_PASSWORD = "your_16_digit_app_password_here" 

@app.route('/api/send-invite', methods=['POST'])
def send_invite():
    data = request.json
    recipient_email = data.get('email')
    name = data.get('name')
    job = data.get('job')
    company = data.get('company')
    meet_link = "https://meet.google.com/abc-defg-hij"

    msg = MIMEMultipart()
    msg['From'] = SENDER_EMAIL
    msg['To'] = recipient_email
    msg['Subject'] = f"Action Required: Interview for {job} at {company}"

    body = f"""
Hi {name},
Your application for the {job} position at {company} has been received and processed by Haveloc AI.
You have been selected to move forward to the AI preliminary interview stage. Please join using the Google Meet link below:
{meet_link}
    """
    msg.attach(MIMEText(body, 'plain'))
    try:
        server = smtplib.SMTP('smtp.gmail.com', 587)
        server.starttls()
        server.login(SENDER_EMAIL, SENDER_APP_PASSWORD)
        server.send_message(msg)
        server.quit()
        return jsonify({"status": "success", "message": "Email sent!"}), 200
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)