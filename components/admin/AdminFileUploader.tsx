'use client';

import React, { useState, useRef, type DragEvent, type ChangeEvent } from 'react';
import Image from 'next/image';
import { CloudUpload, Trash2, X } from 'lucide-react';
import { AdminButton } from './AdminButton';

export interface UploadedFileItem {
  id: string;
  name: string;
  size: number | string;
  type?: string;
  url?: string;
  progress?: number;
  isUploading?: boolean;
}

export interface AdminFileUploaderProps {
  title?: string;
  subtitle?: string;
  maxSizeLabel?: string;
  accept?: string;
  multiple?: boolean;
  initialFiles?: UploadedFileItem[];
  onUpload?: (files: File[]) => Promise<void> | void;
  onDelete?: (id: string) => void;
  onBack?: () => void;
  onNext?: () => void;
  className?: string;
}

function formatBytes(bytes: number | string): string {
  if (typeof bytes === 'string') return bytes;
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

function getFileExtension(filename: string): string {
  const parts = filename.split('.');
  if (parts.length > 1) {
    return parts.pop()?.toUpperCase() || 'FILE';
  }
  return 'FILE';
}

function isImageFile(name: string, type?: string): boolean {
  if (type?.startsWith('image/')) return true;
  return /\.(jpg|jpeg|png|webp|gif|avif|svg)$/i.test(name);
}

export function AdminFileUploader({
  title = 'Upload Files',
  subtitle = 'Upload your user-downloadable files.',
  maxSizeLabel = 'Max file size up to 1 GB',
  accept = 'image/*,application/pdf,application/zip,.zip,.c4d,.blend,.pdf',
  multiple = true,
  initialFiles = [
    {
      id: 'demo-1',
      name: 'Product Catalog.pdf',
      size: 20 * 1024 * 1024,
      type: 'application/pdf',
    },
    {
      id: 'demo-2',
      name: 'Cinema 4D Project File.zip',
      size: 20 * 1024 * 1024,
      type: 'application/zip',
    },
  ],
  onUpload,
  onDelete,
  onBack,
  onNext,
  className = '',
}: AdminFileUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [files, setFiles] = useState<UploadedFileItem[]>(initialFiles);
  const [uploadingItem, setUploadingItem] = useState<UploadedFileItem | null>({
    id: 'uploading-demo',
    name: 'Blender Project File.zip',
    size: 300 * 1024 * 1024,
    progress: 50,
    isUploading: true,
  });

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const processFiles = async (selectedFiles: File[]) => {
    if (!selectedFiles.length) return;

    for (const file of selectedFiles) {
      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined;

      // Set active uploading file item with simulated progress
      const newUploadingItem: UploadedFileItem = {
        id: tempId,
        name: file.name,
        size: file.size,
        type: file.type,
        url: previewUrl,
        progress: 25,
        isUploading: true,
      };
      setUploadingItem(newUploadingItem);

      // Simulate step progress
      await new Promise((r) => setTimeout(r, 400));
      setUploadingItem((prev) => (prev ? { ...prev, progress: 65 } : null));

      if (onUpload) {
        try {
          await onUpload([file]);
        } catch {
          // ignore or handle
        }
      }

      await new Promise((r) => setTimeout(r, 400));
      setUploadingItem((prev) => (prev ? { ...prev, progress: 100 } : null));
      await new Promise((r) => setTimeout(r, 200));

      // Append to completed files list
      setFiles((prev) => [
        ...prev,
        {
          id: tempId,
          name: file.name,
          size: file.size,
          type: file.type,
          url: previewUrl,
        },
      ]);
      setUploadingItem(null);
    }
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await processFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const selected = Array.from(e.target.files);
      e.target.value = '';
      await processFiles(selected);
    }
  };

  const handleRemove = (id: string) => {
    setFiles((prev) => prev.filter((item) => item.id !== id));
    if (onDelete) onDelete(id);
  };

  const handleCancelUpload = () => {
    setUploadingItem(null);
  };

  return (
    <div className={`admin-uploader-container flex flex-col items-center w-full max-w-lg mx-auto ${className}`}>
      {/* Title Header */}
      <div className="text-center mb-6">
        <h2 className="font-serif text-3xl sm:text-4xl font-normal text-[#1e293b] tracking-tight">
          {title}
        </h2>
        <p className="text-xs sm:text-sm text-gray-500 mt-1 font-sans">
          {subtitle}
        </p>
      </div>

      {/* Main Elevated Card */}
      <div className="w-full bg-white rounded-[32px] p-5 sm:p-7 shadow-[0_20px_50px_rgba(0,0,0,0.06),0_2px_10px_rgba(0,0,0,0.02)] border border-[#eef0f3] space-y-4">
        {/* Dropzone Box */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`admin-uploader-dropzone cursor-pointer rounded-2xl bg-[#edf0f4] hover:bg-[#e7eaf0] transition-colors p-8 sm:p-10 flex flex-col items-center justify-center text-center ${
            isDragOver ? 'ring-2 ring-black bg-[#e2e6ed]' : ''
          }`}
        >
          {/* Raised White Squircle Cloud Icon */}
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white flex items-center justify-center shadow-[0_4px_14px_rgba(0,0,0,0.06),0_1px_3px_rgba(0,0,0,0.03)] mb-4 text-[#1e293b] hover:scale-105 transition-transform">
            <CloudUpload size={28} strokeWidth={1.8} />
          </div>

          <strong className="text-xs sm:text-sm font-semibold text-[#1e293b]">
            Drop your files here or browse
          </strong>
          <span className="text-[11px] text-gray-400 mt-1">
            {maxSizeLabel}
          </span>

          <input
            ref={fileInputRef}
            type="file"
            accept={accept}
            multiple={multiple}
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {/* Uploaded Files List */}
        <div className="space-y-3 pt-1">
          {files.map((file) => {
            const ext = getFileExtension(file.name);
            const isImg = isImageFile(file.name, file.type) && file.url;

            return (
              <div
                key={file.id}
                className="flex items-center justify-between p-3 sm:p-3.5 bg-white border border-[#e8eaee] rounded-2xl transition-all hover:border-gray-300 shadow-[0_1px_3px_rgba(0,0,0,0.02)]"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {/* Thumbnail / Badge */}
                  <div className="w-12 h-12 rounded-xl bg-[#f4f5f8] flex items-center justify-center shrink-0 border border-[#eef0f3] overflow-hidden text-gray-500 font-bold text-xs uppercase tracking-wider">
                    {isImg ? (
                      <Image
                        src={file.url!}
                        alt={file.name}
                        width={48}
                        height={48}
                        className="w-full h-full object-cover"
                      />
                    ) : ext === 'PDF' ? (
                      <span className="text-[11px] font-semibold text-gray-600">PDF</span>
                    ) : ext === 'ZIP' ? (
                      <span className="text-[11px] font-semibold text-gray-600">ZIP</span>
                    ) : (
                      <span className="text-[10px] font-semibold text-gray-600">{ext.slice(0, 4)}</span>
                    )}
                  </div>

                  {/* Name and Size */}
                  <div className="min-w-0 text-left">
                    <p className="text-xs sm:text-sm font-semibold text-[#1e293b] truncate max-w-[200px] sm:max-w-[270px]">
                      {file.name}
                    </p>
                    <span className="text-[11px] text-gray-400 block mt-0.5">
                      {formatBytes(file.size)}
                    </span>
                  </div>
                </div>

                {/* Delete Button */}
                <button
                  type="button"
                  onClick={() => handleRemove(file.id)}
                  className="w-9 h-9 flex items-center justify-center text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors shrink-0"
                  aria-label={`Remove ${file.name}`}
                  title="Remove file"
                >
                  <Trash2 size={17} strokeWidth={1.8} />
                </button>
              </div>
            );
          })}

          {/* Three Dots Separator (Matches the screenshot) */}
          <div className="flex items-center justify-center gap-1.5 py-1">
            <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
            <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
            <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
          </div>

          {/* Active Uploading Item with Progress Bar */}
          {uploadingItem && (
            <div className="p-3.5 sm:p-4 bg-white border border-[#e8eaee] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.02)] space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-xl bg-[#f4f5f8] flex items-center justify-center shrink-0 border border-[#eef0f3] text-gray-500 font-bold text-xs uppercase tracking-wider">
                    {uploadingItem.url ? (
                      <Image
                        src={uploadingItem.url}
                        alt={uploadingItem.name}
                        width={48}
                        height={48}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-[11px] font-semibold text-gray-600">
                        {getFileExtension(uploadingItem.name)}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 text-left">
                    <p className="text-xs sm:text-sm font-semibold text-[#1e293b] truncate max-w-[200px] sm:max-w-[260px]">
                      {uploadingItem.name}
                    </p>
                    <span className="text-[11px] text-gray-500 block mt-0.5">
                      {typeof uploadingItem.size === 'number'
                        ? `${formatBytes((uploadingItem.size * (uploadingItem.progress || 50)) / 100)} of ${formatBytes(uploadingItem.size)}`
                        : `${uploadingItem.progress || 50}% uploaded`}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleCancelUpload}
                  className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-gray-700 rounded-lg transition-colors shrink-0"
                  aria-label="Cancel upload"
                  title="Cancel"
                >
                  <X size={17} strokeWidth={2} />
                </button>
              </div>

              {/* Progress Bar Track and Dark Fill */}
              <div className="w-full h-1.5 bg-[#eef0f4] rounded-full overflow-hidden">
                <div
                  className="h-full bg-black rounded-full transition-all duration-300"
                  style={{ width: `${uploadingItem.progress || 50}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Pill Action Buttons (Back & Next) */}
      <div className="flex items-center justify-center gap-4 mt-6 w-full max-w-sm">
        <AdminButton
          variant="pill"
          onClick={onBack}
          className="flex-1 justify-center !min-h-[46px] !rounded-full !bg-white !text-black !shadow-[0_4px_14px_rgba(0,0,0,0.06)] hover:!shadow-[0_6px_18px_rgba(0,0,0,0.1)] !border-white"
        >
          Back
        </AdminButton>

        <AdminButton
          variant="primary"
          onClick={onNext}
          className="flex-1 justify-center !min-h-[46px] !rounded-full !bg-black hover:!bg-zinc-800 !text-white !shadow-[0_4px_14px_rgba(0,0,0,0.2)]"
        >
          Next
        </AdminButton>
      </div>
    </div>
  );
}
