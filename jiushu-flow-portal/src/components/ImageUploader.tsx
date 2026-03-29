/**
 * 图片上传组件
 * 支持拖拽/点击上传多张图片，预览和删除
 */

import { useCallback, useRef, useState } from 'react';

interface ImageUploaderProps {
  images: { url: string; name: string }[];
  onImagesChange: (images: { url: string; name: string }[]) => void;
  maxImages?: number;
  disabled?: boolean;
}

export function ImageUploader({ images, onImagesChange, maxImages = 5, disabled }: ImageUploaderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (!files) return;

      Array.from(files).forEach((file) => {
        if (images.length >= maxImages) return;
        if (!file.type.startsWith('image/')) return;

        const reader = new FileReader();
        reader.onload = (event) => {
          const url = event.target?.result as string;
          onImagesChange([...images, { url, name: file.name }]);
        };
        reader.readAsDataURL(file);
      });

      if (inputRef.current) {
        inputRef.current.value = '';
      }
    },
    [images, maxImages, onImagesChange]
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);

      const files = e.dataTransfer.files;
      Array.from(files).forEach((file) => {
        if (images.length >= maxImages) return;
        if (!file.type.startsWith('image/')) return;

        const reader = new FileReader();
        reader.onload = (event) => {
          const url = event.target?.result as string;
          onImagesChange([...images, { url, name: file.name }]);
        };
        reader.readAsDataURL(file);
      });
    },
    [images, maxImages, onImagesChange]
  );

  const handleRemove = useCallback(
    (index: number) => {
      onImagesChange(images.filter((_, i) => i !== index));
    },
    [images, onImagesChange]
  );

  return (
    <div className="space-y-3">
      {/* 图片预览区 */}
      {images.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {images.map((img, index) => (
            <div
              key={img.url}
              className="relative group"
              style={{ width: 64, height: 64 }}
            >
              <img
                src={img.url}
                alt={img.name}
                className="w-full h-full object-cover rounded-lg"
                style={{ border: '1px solid #e4e4e7' }}
              />
              {!disabled && (
                <button
                  onClick={() => handleRemove(index)}
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-xs opacity-0 group-hover:opacity-100 transition-opacity"
                  style={{ background: '#ef4444', color: '#ffffff' }}
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 上传区域 */}
      {images.length < maxImages && !disabled && (
        <div
          className={`border-2 border-dashed rounded-xl p-4 text-center transition-colors cursor-pointer ${
            isDragging ? '' : ''
          }`}
          style={{
            borderColor: isDragging ? '#3b82f6' : '#e4e4e7',
            background: isDragging ? '#eff6ff' : 'transparent',
          }}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
        >
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFileSelect}
            className="hidden"
          />
          <div className="flex flex-col items-center gap-1">
            <span className="text-2xl">📷</span>
            <span className="text-xs" style={{ color: '#71717a' }}>
              {isDragging ? '松开上传图片' : `点击或拖拽上传（${images.length}/${maxImages}）`}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
