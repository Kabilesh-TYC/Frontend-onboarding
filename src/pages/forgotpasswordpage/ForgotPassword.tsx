import React, { useState, useEffect, useCallback, useMemo, memo } from 'react';
import { AnimatePresence, motion, Variants } from 'framer-motion';
import { Mail, Lock, ArrowLeft, CheckCircle, Eye, EyeOff, Shield, Clock } from 'lucide-react';
import Layout from '../layout/Layout';
import toast from 'react-hot-toast';
import { ForgotPassword, ForgotPasswordVerify, PasswordUpdate } from './Services';

// Types
interface PasswordStrength {
  score: number;
  feedback: Array<{ test: boolean; text: string }>;
}

import InputField from './Input';



interface PasswordInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  error?: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

interface StepIndicator {
  id: string;
  label: string;
  active: boolean;
}

// Constants
const OTP_LENGTH = 6 as const;
const RESEND_TIMEOUT = 60 as const;
const PASSWORD_REQUIREMENTS = [
  { test: (pwd: string) => pwd.length >= 8, text: 'At least 8 characters' },
  { test: (pwd: string) => /[a-z]/.test(pwd), text: 'One lowercase letter' },
  { test: (pwd: string) => /[A-Z]/.test(pwd), text: 'One uppercase letter' },
  { test: (pwd: string) => /\d/.test(pwd), text: 'One number' },
  { test: (pwd: string) => /[!@#$%^&*(),.?":{}|<>]/.test(pwd), text: 'One special character' },
] as const;

// Animation variants
const containerVariants: Variants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.3, ease: 'easeOut' }
  },
  exit: {
    opacity: 0,
    y: -20,
    transition: { duration: 0.2, ease: 'easeIn' }
  }
};

const buttonVariants: Variants = {
  hover: { scale: 1.02 },
  tap: { scale: 0.98 }
};

// Utility functions
const validateEmail = (email: string): boolean =>
  /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email);

const validateOtp = (otp: string[]): boolean =>
  otp.join('').length === OTP_LENGTH && otp.every(digit => /^\d$/.test(digit));

// Memoized Components


const PasswordInput = memo<PasswordInputProps>(({ error, ...props }) => {
  const [showPassword, setShowPassword] = useState(false);

  const togglePasswordVisibility = useCallback(() => {
    setShowPassword(prev => !prev);
  }, []);

  return (
    <div className="space-y-2">
      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none z-10">
          <Lock className="w-5 h-5 text-white/60" />
        </div>
        <motion.input
          type={showPassword ? 'text' : 'password'}
          className={`w-full pl-12 pr-12 py-4 bg-white/10 backdrop-blur-sm border-2 border-white/30 
            rounded-xl text-white placeholder-white/60 focus:border-brand-400 focus:ring-4 
            focus:ring-brand-400/30 transition-all duration-200 outline-none
            ${error ? 'border-red-400 focus:border-red-400 focus:ring-red-400/30' : ''}`}
          whileFocus={{ scale: 1.01, boxShadow: "0 0 20px rgba(52, 130, 218, 0.3)" }}
          {...(props as React.ComponentProps<typeof motion.input>)}
        />
        <button
          type="button"
          onClick={togglePasswordVisibility}
          className="absolute inset-y-0 right-0 pr-4 flex items-center hover:bg-white/10 
            rounded-r-xl transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500 z-10"
          aria-label={showPassword ? 'Hide password' : 'Show password'}
        >
          {showPassword ? (
            <EyeOff className="w-5 h-5 text-white/60" />
          ) : (
            <Eye className="w-5 h-5 text-white/60" />
          )}
        </button>
      </div>
      {error && (
        <motion.p
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-red-300 text-sm font-medium flex items-center gap-2"
          role="alert"
          aria-live="polite"
        >
          <div className="w-1 h-1 bg-red-300 rounded-full flex-shrink-0" />
          {error}
        </motion.p>
      )}
    </div>
  );
});

PasswordInput.displayName = 'PasswordInput';

const LoadingSpinner = memo(() => (
  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
));

LoadingSpinner.displayName = 'LoadingSpinner';

const PasswordStrengthMeter = memo<{ password: string }>(({ password }) => {
  const passwordStrength = useMemo((): PasswordStrength => {
    if (!password) return { score: 0, feedback: [] };

    const feedback = PASSWORD_REQUIREMENTS.map(({ test, text }) => ({
      test: test(password),
      text
    }));

    const score = feedback.filter(check => check.test).length;
    return { score, feedback };
  }, [password]);

  if (!password) return null;

  const getStrengthColor = (score: number): string => {
    if (score <= 2) return 'bg-red-400';
    if (score <= 3) return 'bg-yellow-400';
    return 'bg-green-400';
  };

  const getStrengthText = (score: number): string => {
    if (score <= 2) return 'Weak';
    if (score <= 3) return 'Medium';
    return 'Strong';
  };

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      className="space-y-3"
      role="region"
      aria-label="Password strength indicator"
    >
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium text-white/80">Password Strength:</span>
        <span className={`text-sm font-semibold ${passwordStrength.score <= 2 ? 'text-red-300' :
          passwordStrength.score <= 3 ? 'text-yellow-300' :
            'text-green-300'
          }`}>
          {getStrengthText(passwordStrength.score)}
        </span>
        <div className="flex-1 h-2 bg-white/20 rounded-full overflow-hidden">
          <motion.div
            className={`h-full transition-all duration-300 ${getStrengthColor(passwordStrength.score)}`}
            initial={{ width: 0 }}
            animate={{ width: `${(passwordStrength.score / 5) * 100}%` }}
          />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-1">
        {passwordStrength.feedback.map((check) => (
          <div
            key={check.text}
            className={`flex items-center gap-2 text-xs transition-colors duration-200 ${check.test ? 'text-green-300' : 'text-white/50'
              }`}
          >
            <motion.div
              className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${check.test ? 'bg-green-400' : 'bg-white/30'
                }`}
              animate={{ scale: check.test ? 1.2 : 1 }}
              transition={{ duration: 0.2 }}
            />
            {check.text}
          </div>
        ))}
      </div>
    </motion.div>
  );
});

PasswordStrengthMeter.displayName = 'PasswordStrengthMeter';

const StepIndicators = memo<{ steps: StepIndicator[] }>(({ steps }) => (
  <div className="flex items-center justify-center mb-8" role="progressbar" aria-label="Recovery progress">
    {steps.map((step, index) => {
      const isCompleted = index < steps.findIndex(s => s.active);
      const isCurrent = step.active;

      return (
        <div key={step.id} className="flex items-center">
          <motion.div
            className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium 
              transition-all duration-300 backdrop-blur-sm border-2 ${isCurrent
                ? 'bg-brand-500/80 text-white border-brand-400 shadow-lg shadow-brand-500/30'
                : isCompleted
                  ? 'bg-green-500/80 text-white border-green-400'
                  : 'bg-white/10 text-white/60 border-white/30'
              }`}
            whileHover={{ scale: 1.05 }}
            aria-label={`Step ${index + 1}: ${step.label}${isCurrent ? ' (current)' : isCompleted ? ' (completed)' : ''}`}
          >
            {isCompleted ? (
              <CheckCircle className="w-4 h-4" />
            ) : (
              index + 1
            )}
          </motion.div>
          {index < steps.length - 1 && (
            <div className={`w-12 h-0.5 mx-2 transition-all duration-300 rounded ${isCompleted ? 'bg-green-400/60' : 'bg-white/20'
              }`} />
          )}
        </div>
      );
    })}
  </div>
));

StepIndicators.displayName = 'StepIndicators';

// Custom hooks
const useTimer = (initialValue: number) => {
  const [timer, setTimer] = useState(initialValue);

  useEffect(() => {
    if (timer <= 0) return;

    const interval = setInterval(() => {
      setTimer(prev => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(interval);
  }, [timer]);

  return [timer, setTimer] as const;
};

const useOtp = (length: number) => {
  const [otp, setOtp] = useState<string[]>(() => Array(length).fill(''));

  const handleChange = useCallback((value: string, index: number) => {
    if (/[^0-9]/.test(value) || value.length > 1) return;

    const newOtp = [...otp];
    newOtp[index] = value;
    setOtp(newOtp);

    if (value && index < length - 1) {
      const nextInput = document.getElementById(`otp-${index + 1}`);
      nextInput?.focus();
    }
  }, [otp, length]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      const prevInput = document.getElementById(`otp-${index - 1}`);
      prevInput?.focus();
    }
  }, [otp]);

  const handlePaste = useCallback((e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const paste = e.clipboardData.getData('text').slice(0, length);
    if (new RegExp(`^\\d{${length}}$`).test(paste)) {
      setOtp(paste.split(''));
      // Focus the last input
      setTimeout(() => {
        document.getElementById(`otp-${length - 1}`)?.focus();
      }, 0);
    }
  }, [length]);

  const reset = useCallback(() => {
    setOtp(Array(length).fill(''));
  }, [length]);

  return {
    otp,
    handleChange,
    handleKeyDown,
    handlePaste,
    reset,
    isValid: validateOtp(otp)
  };
};

// Main Component
const PasswordRecovery: React.FC = () => {
  // State
  const [currentStep, setCurrentStep] = useState<'email' | 'verify' | 'reset'>('email');
  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  // Custom hooks
  const [otpTimer, setOtpTimer] = useTimer(0);
  const otpHandler = useOtp(OTP_LENGTH);

  // Computed values
  const isValidEmail = useMemo(() => validateEmail(email), [email]);
  const passwordStrength = useMemo((): PasswordStrength => {
    if (!newPassword) return { score: 0, feedback: [] };

    const feedback = PASSWORD_REQUIREMENTS.map(({ test, text }) => ({
      test: test(newPassword),
      text
    }));

    const score = feedback.filter(check => check.test).length;
    return { score, feedback };
  }, [newPassword]);

  const stepIndicators: StepIndicator[] = useMemo(() => [
    { id: 'email', label: 'Email', active: currentStep === 'email' },
    { id: 'verify', label: 'Verify', active: currentStep === 'verify' },
    { id: 'reset', label: 'Reset', active: currentStep === 'reset' }
  ], [currentStep]);

  // Event handlers
  const handleSendOtp = useCallback(async () => {
    if (!isValidEmail) {
      setError('Please enter a valid email address');
      toast.error('Please enter a valid email address');
      return;
    }

    setError('');
    setIsLoading(true);

    try {
      const response = await ForgotPassword(email);
      toast.success(response.message);
      setCurrentStep('verify');
      setOtpTimer(RESEND_TIMEOUT);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to send OTP';
      setError(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }, [email, isValidEmail, setOtpTimer]);

  const handleVerifyOtp = useCallback(async () => {
    if (!otpHandler.isValid) {
      const message = 'Please enter a valid 6-digit OTP';
      setError(message);
      toast.error(message);
      return;
    }

    setError('');
    setIsLoading(true);

    try {
      const response = await ForgotPasswordVerify(email, otpHandler.otp.join(''));
      toast.success(response?.message ?? "OTP verified successfully");
      setCurrentStep('reset');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to verify OTP';
      setError(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }, [email, otpHandler.isValid, otpHandler.otp]);

  const handlePasswordUpdate = useCallback(async () => {
    if (passwordStrength.score < 4) {
      const message = 'Please ensure your password meets all requirements';
      setError(message);
      toast.error(message);
      return;
    }

    setError('');
    setIsLoading(true);

    try {
      const response = await PasswordUpdate(email, newPassword);
      if (response.success) {
        toast.success(response?.message ?? "Password updated successfully");
        setTimeout(() => window.location.href = '/login', 1500);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error updating password';
      setError(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }, [email, newPassword, passwordStrength.score]);

  const handleBackToEmail = useCallback(() => {
    setCurrentStep('email');
    otpHandler.reset();
    setOtpTimer(0);
    setError('');
  }, [otpHandler, setOtpTimer]);

  // Render helpers
  const renderEmailStep = () => (
    <div className="space-y-6">
      <InputField
        type="email"
        value={email}
        onChange={(e:React.ChangeEvent<HTMLInputElement>) => setEmail(e.target.value.trim())}
        icon={<Mail className="w-5 h-5 text-white/60" />}
        placeholder="Enter your registered email"
        error={error}
        disabled={isLoading}
        aria-label="Email address for password recovery"
      />

      <motion.button
        variants={buttonVariants}
        whileHover="hover"
        whileTap="tap"
        disabled={isLoading || !email}
        onClick={handleSendOtp}
        className="w-full py-4 bg-gradient-to-r from-brand-500 to-purple-600 text-white 
          rounded-xl font-semibold shadow-lg hover:shadow-xl backdrop-blur-sm
          transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed 
          flex items-center justify-center gap-2"
        aria-describedby={error ? 'email-error' : undefined}
      >
        {isLoading ? (
          <>
            <LoadingSpinner />
            Sending OTP...
          </>
        ) : (
          <>
            <Mail className="w-5 h-5" />
            Send OTP
          </>
        )}
      </motion.button>
    </div>
  );

  const renderVerifyStep = () => (
    <div className="space-y-6">
      <div className="text-center">
        <p className="text-white/80 mb-6">
          Enter the 6-digit OTP sent to{' '}
          <span className="font-semibold text-brand-300">{email}</span>
        </p>
      </div>

      <div className="flex justify-center gap-3 mb-6">
        {otpHandler.otp.map((digit, index) => (
          <motion.input
            key={index}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: index * 0.1 }}
            id={`otp-${index}`}
            type="text"
            maxLength={1}
            value={digit}
            onChange={(e) => otpHandler.handleChange(e.target.value, index)}
            onKeyDown={(e) => otpHandler.handleKeyDown(e, index)}
            onPaste={index === 0 ? otpHandler.handlePaste : undefined}
            className="w-12 h-14 text-center text-xl font-bold bg-white/10 backdrop-blur-sm 
              border-2 border-white/30 rounded-xl text-white focus:border-brand-400 
              focus:ring-4 focus:ring-brand-400/30 outline-none transition-all duration-200"
            disabled={isLoading}
            aria-label={`OTP digit ${index + 1}`}
          />
        ))}
      </div>

      {error && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-red-500/20 backdrop-blur-sm border border-red-400/50 rounded-xl 
            p-3 text-center text-red-200 text-sm"
          role="alert"
          aria-live="polite"
        >
          {error}
        </motion.div>
      )}

      <div className="text-center">
        {otpTimer > 0 ? (
          <div className="flex items-center justify-center gap-2 text-white/70">
            <Clock className="w-4 h-4" />
            <span>
              Resend in {Math.floor(otpTimer / 60)}:{(otpTimer % 60).toString().padStart(2, '0')}
            </span>
          </div>
        ) : (
          <button
            onClick={handleSendOtp}
            className="text-brand-300 hover:text-brand-200 font-semibold hover:underline 
              transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500 rounded px-2 py-1"
            disabled={isLoading}
            aria-label="Resend OTP to email"
          >
            Resend OTP
          </button>
        )}
      </div>

      <motion.button
        variants={buttonVariants}
        whileHover="hover"
        whileTap="tap"
        disabled={isLoading || !otpHandler.isValid}
        onClick={handleVerifyOtp}
        className="w-full py-4 bg-gradient-to-r from-brand-500 to-purple-600 text-white 
          rounded-xl font-semibold shadow-lg hover:shadow-xl backdrop-blur-sm
          transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed 
          flex items-center justify-center gap-2"
      >
        {isLoading ? (
          <>
            <LoadingSpinner />
            Verifying...
          </>
        ) : (
          <>
            <CheckCircle className="w-5 h-5" />
            Verify OTP
          </>
        )}
      </motion.button>

      <button
        onClick={handleBackToEmail}
        className="w-full py-3 text-white/70 hover:text-white font-medium 
          transition-colors flex items-center justify-center gap-2 
          focus:outline-none focus:ring-2 focus:ring-white/50 rounded backdrop-blur-sm"
        disabled={isLoading}
        aria-label="Go back to email input"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Email
      </button>
    </div>
  );

  const renderResetStep = () => (
    <div className="space-y-6">
      <PasswordInput
        value={newPassword}
        onChange={(e) => setNewPassword(e.target.value)}
        placeholder="Enter your new password"
        error={error}
        disabled={isLoading}
        aria-label="New password"
        aria-describedby="password-requirements"
      />

      <PasswordStrengthMeter password={newPassword} />

      <motion.button
        variants={buttonVariants}
        whileHover="hover"
        whileTap="tap"
        disabled={isLoading || !newPassword || passwordStrength.score < 4}
        onClick={handlePasswordUpdate}
        className="w-full py-4 bg-gradient-to-r from-green-500 to-brand-500 text-white 
          rounded-xl font-semibold shadow-lg hover:shadow-xl backdrop-blur-sm
          transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed 
          flex items-center justify-center gap-2"
      >
        {isLoading ? (
          <>
            <LoadingSpinner />
            Updating Password...
          </>
        ) : (
          <>
            <Lock className="w-5 h-5" />
            Update Password
          </>
        )}
      </motion.button>
    </div>
  );

  const getStepDescription = (step: typeof currentStep): string => {
    switch (step) {
      case 'email':
        return 'Enter your email to get started';
      case 'verify':
        return 'Check your email for the OTP';
      case 'reset':
        return 'Create your new password';
    }
  };

  const renderCurrentStep = () => {
    switch (currentStep) {
      case 'email':
        return renderEmailStep();
      case 'verify':
        return renderVerifyStep();
      case 'reset':
        return renderResetStep();
    }
  };

  return (
    <Layout>
      <div className="flex w-full items-center justify-center px-6 py-10 md:w-1/2">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-md"
        >
          <div className="bg-white/10 backdrop-blur-xl rounded-3xl shadow-2xl border border-white/20 p-8">
            {/* Header */}
            <header className="text-center mb-8">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.1, type: 'spring' }}
                className="inline-flex items-center justify-center w-16 h-16 
                  bg-gradient-to-r from-brand-500/80 to-purple-600/80 backdrop-blur-sm 
                  rounded-2xl mb-4 border border-white/20"
              >
                <Shield className="w-8 h-8 text-white" />
              </motion.div>
              <h1 className="text-3xl font-bold text-white mb-2">
                Password Recovery
              </h1>
              <p className="text-white/70">
                {getStepDescription(currentStep)}
              </p>
            </header>

            {/* Progress Steps */}
            <StepIndicators steps={stepIndicators} />

            {/* Main Content */}
            <main>
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentStep}
                  variants={containerVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                >
                  {renderCurrentStep()}
                </motion.div>
              </AnimatePresence>
            </main>
          </div>
        </motion.div>
      </div>
    </Layout>
  );
};

export default memo(PasswordRecovery);