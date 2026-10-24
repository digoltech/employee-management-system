import Nodemailer from 'nodemailer';

let transporter;

export function getEmailTransporter() {
  if (!transporter) {
    transporter = Nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: process.env.EMAIL_PORT,
      secure: true, // Secure for port 465, false for others
      auth: {
        user: process.env.EMAIL_USERNAME,
        pass: process.env.EMAIL_PASSWORD,
      },
      tls: {
        rejectUnauthorized: false, // Allow self-signed certificates
      },
      pool: true,
      maxConnections: 2,
      maxMessages: 100,
      connectionTimeout: 30000,
      socketTimeout: 30000,
    });
  }
  return transporter;
}

export function closeEmailTransporter() {
  transporter?.close();
  transporter = undefined;
}

const sendEmail = async (email, subject, htmlContent, attachments = []) => {
  try {
    const mailOptions = {
      from: `"The One Branding" <no-reply@theonebranding.com>`, // Better email formatting
      to: email,
      subject: subject,
      html: htmlContent,
      attachments: attachments,
      // text: `Hi ${name},\n\nYour OTP is: ${otp}\n\nThis OTP will expire in 15 minutes.\n\nThe One Branding Team`, // Plain text content
    };

    await getEmailTransporter().sendMail(mailOptions);
  } catch (error) {
    // console.error('Error sending email:', error);
    throw new Error('Email could not be sent', error);
  }
};

export default sendEmail;
