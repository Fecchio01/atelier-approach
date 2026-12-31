'use client';

import { useActionState, useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';
import Image from 'next/image';

import { saveProfileAction, saveProfilePhotoAction, type ProfileActionState } from '@/app/(app)/configuracoes/actions';
import { Button, buttonClass, Field, Group, Row } from './ui';

const initialState: ProfileActionState = { status: 'idle', message: '' };
const maxSourcePhotoBytes = 12 * 1024 * 1024;
const maxCompressedPhotoBytes = 240 * 1024;

async function compressProfilePhoto(file: File) {
  if (!file.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem.');
  if (file.size > maxSourcePhotoBytes) throw new Error('A imagem original precisa ter até 12 MB.');

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new window.Image();
    image.src = objectUrl;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Não foi possível abrir essa imagem. Tente outra foto.'));
    });

    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
    let width = Math.max(1, Math.round(image.naturalWidth * scale));
    let height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Seu navegador não conseguiu preparar a imagem.');

    for (let attempt = 0; attempt < 6; attempt += 1) {
      canvas.width = width;
      canvas.height = height;
      context.fillStyle = '#171d20';
      context.fillRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.78));
      if (!blob) throw new Error('Seu navegador não conseguiu preparar a imagem.');
      if (blob.size <= maxCompressedPhotoBytes) {
        return await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Não foi possível ler a imagem.'));
          reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
          reader.readAsDataURL(blob);
        });
      }
      width = Math.max(96, Math.round(width * 0.75));
      height = Math.max(96, Math.round(height * 0.75));
    }

    throw new Error('Essa imagem ficou grande demais. Escolha outra foto.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function ProfileForm({ name: initialName, avatarUrl: initialAvatarUrl, email }: { name: string; avatarUrl: string; email: string }) {
  const [state, formAction, isPending] = useActionState(saveProfileAction, initialState);
  const [name, setName] = useState(initialName);
  const [avatarUrl, setAvatarUrl] = useState(initialAvatarUrl);
  const [editingPhoto, setEditingPhoto] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [photoNotice, setPhotoNotice] = useState('');
  const [photoSaving, setPhotoSaving] = useState(false);

  useEffect(() => setName(initialName), [initialName]);
  useEffect(() => {
    setAvatarUrl(initialAvatarUrl);
    setPhotoFailed(false);
  }, [initialAvatarUrl]);

  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toLocaleUpperCase('pt-BR') || 'A';

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setPhotoError('');
    setPhotoNotice('');
    setPhotoFailed(false);
    try {
      const nextAvatarUrl = await compressProfilePhoto(file);
      setAvatarUrl(nextAvatarUrl);
      input.value = '';

      setPhotoSaving(true);
      const result = await saveProfilePhotoAction(nextAvatarUrl);
      if (result.status === 'saved') {
        setPhotoNotice(result.message);
      } else {
        setAvatarUrl(initialAvatarUrl);
        setPhotoError(result.message);
      }
    } catch (error) {
      setAvatarUrl(initialAvatarUrl);
      setPhotoError(error instanceof Error ? error.message : 'Não foi possível preparar essa imagem.');
      input.value = '';
    } finally {
      setPhotoSaving(false);
    }
  }

  function cancelPhotoEdit() {
    setPhotoError('');
    setEditingPhoto(false);
  }

  return <div className="space-y-4">
    {state.message && <p role={state.status === 'saved' ? 'status' : 'alert'} className={`rounded-card px-4 py-3 text-body ${state.status === 'saved' ? 'bg-brand-soft text-brand-ink' : 'bg-danger/10 text-danger'}`}>{state.message}</p>}
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="avatarUrl" value={avatarUrl} />
      <Group title="Meu perfil" footer="Nome e foto exibidos no sistema.">
        <Row className="justify-between">
          <div role="img" aria-label={`${name || 'Perfil'}: foto de perfil`} className="relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand text-title font-semibold text-on-brand">
            {avatarUrl && !photoFailed ? <Image src={avatarUrl} alt="" width={64} height={64} unoptimized onError={() => setPhotoFailed(true)} className="absolute inset-0 size-full object-cover" /> : initials}
          </div>
          <Button variant="quiet" aria-label="Editar foto de perfil" aria-expanded={editingPhoto} aria-controls="profile-photo-editor" onClick={() => editingPhoto ? cancelPhotoEdit() : setEditingPhoto(true)}>
            {editingPhoto ? 'Fechar' : 'Editar'}
          </Button>
        </Row>
        {editingPhoto ? <Row className="flex-col !items-start">
          <div id="profile-photo-editor" className="grid min-w-0 gap-2">
            <span className="text-body font-medium text-ink">Foto do dispositivo</span>
            <label htmlFor="profile-photo-file" className={buttonClass('secondary', `w-fit ${photoSaving ? 'pointer-events-none opacity-60' : 'cursor-pointer'}`)}>{photoSaving ? 'Salvando foto…' : 'Escolher foto'}</label>
            <input id="profile-photo-file" type="file" accept="image/*" onChange={handlePhotoChange} disabled={photoSaving} className="peer sr-only" aria-describedby="profile-photo-help" />
            <span id="profile-photo-help" className="text-caption text-ink-3">Escolha uma imagem da galeria ou dos arquivos. A foto será salva automaticamente na sua conta.</span>
            {photoNotice ? <span role="status" className="text-caption text-brand-ink">{photoNotice}</span> : null}
            {photoError ? <span role="alert" className="text-caption text-danger">{photoError}</span> : null}
          </div>
        </Row> : null}
        <Row><Field label="Nome exibido" name="name" required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} className="flex-1" /></Row>
        <Row className="flex-wrap justify-between gap-y-0">
          <span className="text-body text-ink">E-mail de acesso</span>
          <span className="min-w-0 text-body text-ink-3 [overflow-wrap:anywhere]">{email}</span>
        </Row>
      </Group>
      <Button type="submit" variant="primary" disabled={isPending} className="w-full sm:w-auto">{isPending ? 'Salvando perfil…' : 'Salvar perfil'}</Button>
    </form>
  </div>;
}
