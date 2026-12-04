import client from './client'
import type { ResearchDocument, LibraryFolder, PaperSearchResult, PaperSearchFilters, PaperSearchMode, PaperSearchSort, Collection, CollectionDetail } from '../types/webLibrary'

export interface SaveWebLibraryDocumentPayload {
  id?:          string
  title:        string
  authors:      string[]
  docType:      string
  year?:        number
  journal?:     string
  filePath?:    string
  isFullText:   boolean
  tldr?:        string
  conclusions?: string
  abstract?:    string
  results?:     string
  intro?:       string
  methodology?: string
  limitations?: string
  literature?:  string
  tags:         string[]
  folderId?:    string | null
}

export type ImportWebLibraryDocumentItem = Omit<SaveWebLibraryDocumentPayload, 'id'>

export interface WebLibrarySearchResponse {
  query:         string
  results:       PaperSearchResult[]
  page:          number
  pageSize:      number
  totalReturned: number
  /** How the server searched: 'doi' when the query was a DOI, whatever mode was sent. */
  mode?:         PaperSearchMode | 'doi'
  sort?:         PaperSearchSort
  /** Continents or regions the topic named, and whether their countries were searched too. Empty when none (or the server does not expand). */
  regions?:      SearchRegion[]
  /** The OpenAlex topics the results fall under, most results first, counted before any topic filter. */
  topics?:       SearchTopic[]
}

/** An OpenAlex topic among a search's results: "Artificial intelligence in education", its field, and how many results it covers. */
export interface SearchTopic {
  name:  string
  field: string | null
  count: number
}

/** A region a topic named: "Africa", 54 countries, and whether papers naming only a country (Kenya, Ghana) were searched as well. */
export interface SearchRegion {
  name:         string
  countryCount: number
  expanded:     boolean
}

export interface SaveFromSearchPayload {
  canonicalId:    string
  openAlexWorkId?: string
  doi?:            string
  title:           string
  authors:         string[]
  year?:           number
  journal?:        string
  abstract?:       string
  citationCount?:  number
  folderId?:       string | null
}

export const webLibraryApi = {
  getDocuments: async (): Promise<ResearchDocument[]> => {
    const res = await client.get<{ success: boolean; data: ResearchDocument[] }>('/api/v1/web-library')
    return res.data.data ?? (res.data as unknown as ResearchDocument[])
  },

  saveDocument: async (payload: SaveWebLibraryDocumentPayload): Promise<ResearchDocument> => {
    const res = await client.post<{ success: boolean; data: ResearchDocument }>('/api/v1/web-library', payload)
    return res.data.data ?? (res.data as unknown as ResearchDocument)
  },

  deleteDocument: async (id: string): Promise<void> => {
    await client.delete(`/api/v1/web-library/${id}`)
  },

  importDocuments: async (documents: ImportWebLibraryDocumentItem[]): Promise<{ importedCount: number }> => {
    const res = await client.post<{ success: boolean; data: { importedCount: number } }>(
      '/api/v1/web-library/import',
      { documents },
    )
    return res.data.data ?? (res.data as unknown as { importedCount: number })
  },

  getFolders: async (): Promise<LibraryFolder[]> => {
    const res = await client.get<{ success: boolean; data: LibraryFolder[] }>('/api/v1/web-library/folders')
    return res.data.data ?? (res.data as unknown as LibraryFolder[])
  },

  createFolder: async (name: string): Promise<LibraryFolder> => {
    const res = await client.post<{ success: boolean; data: LibraryFolder }>('/api/v1/web-library/folders', { name })
    return res.data.data ?? (res.data as unknown as LibraryFolder)
  },

  renameFolder: async (id: string, name: string): Promise<LibraryFolder> => {
    const res = await client.put<{ success: boolean; data: LibraryFolder }>(`/api/v1/web-library/folders/${id}`, { name })
    return res.data.data ?? (res.data as unknown as LibraryFolder)
  },

  deleteFolder: async (id: string): Promise<void> => {
    await client.delete(`/api/v1/web-library/folders/${id}`)
  },

  searchPapers: async (
    query: string, page = 1, pageSize = 20, filters: PaperSearchFilters = {},
    mode: PaperSearchMode = 'topic', sort: PaperSearchSort = 'relevance', expandRegions = true,
  ): Promise<WebLibrarySearchResponse> => {
    // Unset filters are left off the URL entirely rather than sent as empty strings.
    const filterParams = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined && v !== '' && v !== false))
    const res = await client.get<{ success: boolean; data: WebLibrarySearchResponse }>('/api/v1/web-library/search', {
      params: { query, page, pageSize, ...filterParams, ...(mode !== 'topic' ? { mode } : {}), ...(sort !== 'relevance' ? { sort } : {}),
        // Expansion is the server's default, so only turning it off is sent.
        ...(expandRegions ? {} : { expandRegions: false }) },
    })
    return res.data.data ?? (res.data as unknown as WebLibrarySearchResponse)
  },

  saveFromSearch: async (payload: SaveFromSearchPayload): Promise<ResearchDocument> => {
    const res = await client.post<{ success: boolean; data: ResearchDocument }>('/api/v1/web-library/save-from-search', payload)
    return res.data.data ?? (res.data as unknown as ResearchDocument)
  },

  getCollections: async (): Promise<Collection[]> => {
    const res = await client.get<{ success: boolean; data: Collection[] }>('/api/v1/web-library/collections')
    return res.data.data ?? (res.data as unknown as Collection[])
  },

  getCollectionDetail: async (id: string): Promise<CollectionDetail> => {
    const res = await client.get<{ success: boolean; data: CollectionDetail }>(`/api/v1/web-library/collections/${id}`)
    return res.data.data ?? (res.data as unknown as CollectionDetail)
  },

  createCollection: async (name: string, description?: string): Promise<Collection> => {
    const res = await client.post<{ success: boolean; data: Collection }>('/api/v1/web-library/collections', { name, description })
    return res.data.data ?? (res.data as unknown as Collection)
  },

  updateCollection: async (id: string, name: string, description?: string): Promise<Collection> => {
    const res = await client.put<{ success: boolean; data: Collection }>(`/api/v1/web-library/collections/${id}`, { name, description })
    return res.data.data ?? (res.data as unknown as Collection)
  },

  /** Server-side copy: same description and papers, name + " (copy)". */
  duplicateCollection: async (id: string): Promise<Collection> => {
    const res = await client.post<{ success: boolean; data: Collection }>(`/api/v1/web-library/collections/${id}/duplicate`)
    return res.data.data ?? (res.data as unknown as Collection)
  },

  deleteCollection: async (id: string): Promise<void> => {
    await client.delete(`/api/v1/web-library/collections/${id}`)
  },

  addToCollection: async (collectionId: string, documentId: string): Promise<void> => {
    await client.post(`/api/v1/web-library/collections/${collectionId}/papers`, { documentId })
  },

  removeFromCollection: async (collectionId: string, documentId: string): Promise<void> => {
    await client.delete(`/api/v1/web-library/collections/${collectionId}/papers/${documentId}`)
  },
}
