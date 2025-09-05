import React from 'react';
import './loading-dots.css';

interface LoadingDotsProps {
  size?: number;
  className?: string;
}

export const LoadingDots: React.FC<LoadingDotsProps> = ({ size = 25, className = "" }) => {
  return (
    <div className={`loading-dots-container ${className}`}>
      <div 
        className="loading-dot loading-dot-1"
        style={{
          width: `${size}px`,
          height: `${size}px`,
        }}
      />
      <div 
        className="loading-dot loading-dot-2"
        style={{
          width: `${size}px`,
          height: `${size}px`,
        }}
      />
      <div 
        className="loading-dot loading-dot-3"
        style={{
          width: `${size}px`,
          height: `${size}px`,
        }}
      />
    </div>
  );
};

// Full screen loading overlay component
export const LoadingOverlay: React.FC<{ message?: string }> = ({ message = "Loading..." }) => {
  return (
    <div className="flex flex-col items-center justify-center min-h-[400px] bg-gray-50/50">
      <LoadingDots size={30} className="mb-4" />
      {message && (
        <p className="text-gray-600 text-sm font-medium">{message}</p>
      )}
    </div>
  );
};

export default LoadingDots;
