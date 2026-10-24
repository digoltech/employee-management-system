import { readFile } from 'node:fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import sendEmail from './sendEmail.js';

// Custom __dirname for ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const injectData = (template, data) => {
  return template.replace(/{{(.*?)}}/g, (_, key) => data[key.trim()] || '');
};

const adminEmail = 'info.theonebranding@gmail.com';
const templateCache = new Map();

const getTemplate = (templateName) => {
  const templatePath = path.join(__dirname, 'templates', templateName);
  if (!templateCache.has(templatePath)) {
    const templatePromise = readFile(templatePath, 'utf-8').catch((error) => {
      templateCache.delete(templatePath);
      throw error;
    });
    templateCache.set(templatePath, templatePromise);
  }
  return templateCache.get(templatePath);
};

const sendResetPasswordEmail = async (email, name, otp) => {
  const template = await getTemplate('resetPassword.html');
  const htmlContent = injectData(template, { name, otp });

  await sendEmail(email, 'Reset Your Password', htmlContent);
};

const sendResetPasswordSuccessEmail = async (email, name) => {
  const template = await getTemplate('successResetPassword.html');
  const htmlContent = injectData(template, { name });

  await sendEmail(email, 'Password Reset Successfully', htmlContent);
};

const sendLeaveRequestEmail = async (email, reason, startDate, endDate) => {
  const template = await getTemplate('leaveRequest.html');
  const htmlContent = injectData(template, { email, reason, startDate, endDate });

  await sendEmail(adminEmail, 'Leave Request Submitted', htmlContent);
};

const sendLeaveStatusEmail = async (email, reason, startDate, endDate, status) => {
  const template = await getTemplate('leaveStatus.html');
  const htmlContent = injectData(template, { email, reason, startDate, endDate, status });

  await sendEmail(email, 'Leave Request Status Update', htmlContent);
};

const sendInvitationRequestEmail = async (email) => {
  const template = await getTemplate('invitationRequest.html');
  const htmlContent = injectData(template, { email });

  await sendEmail(email, 'Invitation Request', htmlContent);
};

const sendDailyReportSubmittedEmail = async ({
  name,
  email,
  employeeCode,
  reportDate,
  reportText,
}) => {
  const template = await getTemplate('dailyReportSubmitted.html');

  let subject = 'Daily Work Report';
  let body = reportText || '';
  if (reportText && reportText.startsWith('Subject:')) {
    const parts = reportText.split(/\n\n/);
    const subjectLine = parts.shift() || '';
    subject = subjectLine.replace(/^Subject:\s*/i, '').trim() || subject;
    body = parts.join('\n\n').trim();
  }

  const htmlContent = injectData(template, {
    name,
    email,
    employeeCode,
    date: reportDate,
    subject,
    body,
  });

  const subjectLine = `Daily Work Report - ${name} - ${reportDate}`;
  await sendEmail(adminEmail, subjectLine, htmlContent);
};

const sendOnboardingInvitationEmail = async (email, name, employeeCode, password, joinedDate) => {
  const template = await getTemplate('onboardingInvitation.html');
  const formattedDate = joinedDate ? new Date(joinedDate).toLocaleDateString('en-GB') : 'N/A';
  const htmlContent = injectData(template, {
    name,
    email,
    employeeCode,
    password,
    joinedDate: formattedDate,
  });

  await sendEmail(email, 'Welcome to The One Branding - Onboarding Details', htmlContent);
};

export {
  sendResetPasswordEmail,
  sendResetPasswordSuccessEmail,
  sendLeaveRequestEmail,
  sendLeaveStatusEmail,
  sendInvitationRequestEmail,
  sendDailyReportSubmittedEmail,
  sendOnboardingInvitationEmail,
};
