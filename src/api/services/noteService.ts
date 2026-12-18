import apiClient from '../client';
import type { Note, CreateNoteRequest, NoteableType, NoteFilters } from '../types/note';
import { NOTEABLE_TYPES } from '../types/note';

class NoteService {
  async getNotes(
    type: NoteableType, 
    id: number, 
    includeFiles: boolean
  ): Promise<Note[]> {
    const params = new URLSearchParams();
    if (includeFiles) {
      params.append('includeFiles', 'true');
    }

    const response = await apiClient.get<Note[]>(
      `/Note/by-type/${type}/${id}?${params.toString()}`
    );
    return response.data;
  }

  async getCreditNotes(creditId: number): Promise<Note[]> {
    return this.getNotes(NOTEABLE_TYPES.CREDIT, creditId, false);
  }

  async getFileByNote(noteId: number): Promise<string> {
    const response = await apiClient.get<string>(
      `/Note/file/${noteId}`
    );
    return response.data;
  }

  async getClientNotes(clientId: number): Promise<Note[]> {
    return this.getNotes(NOTEABLE_TYPES.CLIENT, clientId, true);
  }

  async createNote(noteData: CreateNoteRequest): Promise<Note> {
    const formData = new FormData();

    const noteableTypeValue: Record<NoteableType, string> = {
      credit: '1',
      client: '2',
      payment: '3',
    };

    // Используем точные имена полей DTO и числовое значение enum, чтобы
    // ASP.NET FormModelBinder одинаково обрабатывал запрос во всех окружениях.
    formData.append('NoteableType', noteableTypeValue[noteData.noteableType]);
    formData.append('NoteableId', noteData.noteableId.toString());
    formData.append('Content', noteData.content.trim());

    if (noteData.remindDate) {  
      formData.append('RemindDate', noteData.remindDate.toISOString());
    }

    if (noteData.file) {
      formData.append('File', noteData.file, noteData.file.name);
    }

    const response = await apiClient.post<Note>('/Note', formData, {
      // Вложение сначала проходит через backend, а затем загружается в
      // файловый сервис. Общего таймаута клиента (10 секунд) для этого мало.
      timeout: 120_000,
      // У apiClient по умолчанию application/json. Для FormData заголовок
      // должен сформировать браузер вместе с корректным boundary.
      headers: {
        'Content-Type': undefined,
      },
    });
    
    return response.data;
  }

  async deleteNote(id: number): Promise<void> {
    await apiClient.delete(`/Note/${id}`);
  }
}

export default new NoteService();
