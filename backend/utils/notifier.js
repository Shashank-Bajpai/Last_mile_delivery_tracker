const nodemailer = require('nodemailer');
const { query } = require('../database/db');

// Create transporter if env config is present
let transporter = null;
if (process.env.SMTP_HOST && process.env.SMTP_PORT && process.env.SMTP_USER && process.env.SMTP_PASS) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT),
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
  console.log('Nodemailer SMTP transporter initialized.');
} else {
  console.log('No SMTP configuration found. Notifications will be logged to database & console (mocked).');
}

/**
 * Sends a notification (simulated or real SMTP) and logs it in the DB.
 * @param {number} orderId - Associated order ID
 * @param {string} recipientEmail - Customer email
 * @param {string} messageText - The body of the message
 */
async function sendNotification(orderId, recipientEmail, messageText) {
  console.log(`[Notification Engine] Sending alert to ${recipientEmail} for Order #${orderId}: "${messageText}"`);

  let dbStatus = 'Sent';

  if (transporter) {
    try {
      await transporter.sendMail({
        from: process.env.SMTP_FROM || '"Last-Mile Logistics" <noreply@logistics.com>',
        to: recipientEmail,
        subject: `Delivery Update - Order #${orderId}`,
        text: messageText,
        html: `<div style="font-family: sans-serif; padding: 20px; color: #333;">
                <h2 style="color: #6366f1;">Delivery Update</h2>
                <p>Hello,</p>
                <p>${messageText}</p>
                <hr style="border: 0; border-top: 1px solid #eee;" />
                <p style="font-size: 12px; color: #999;">This is an automated delivery status alert from Last-Mile Tracker.</p>
               </div>`
      });
      console.log(`[Notification Engine] Email sent successfully via SMTP to ${recipientEmail}`);
    } catch (err) {
      console.error(`[Notification Engine] SMTP failed:`, err.message);
      dbStatus = 'Failed';
    }
  }

  // Log in notifications table
  try {
    const { query } = require('../database/db'); // avoid circular dependency issues
    await query.run(
      'INSERT INTO notifications (order_id, type, recipient, content, status) VALUES (?, ?, ?, ?, ?)',
      [orderId, 'email', recipientEmail, messageText, dbStatus]
    );
  } catch (err) {
    console.error('Error logging notification to database:', err);
  }
}

module.exports = {
  sendNotification
};
