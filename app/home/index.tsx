'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { ArrowLeftRight, Code2, Eye, FileDown, RotateCw, ScanLine } from 'lucide-react'
import { ZplFileUpload } from './ZplFileUpload'
import { PdfActionsModal } from './PdfActionsModal'
import { LoginButton } from '../auth'
import { AlertBanner } from '../alerts/AlertBanner'
import { generateLocalPreview, type LocalPreviewPage } from './conversorSVG'
import {
  DEFAULT_PDF_DENSITY_DPMM,
  isPdfDensityDpmm,
  PDF_DENSITIES,
  type PdfDensityDpmm,
} from '@/types/pdfDensity'
import {
  DEFAULT_PDF_QUALITY,
  isPdfQuality,
  PDF_QUALITIES,
  type PdfQuality,
} from '@/types/pdfQuality'
import {
  completePrintJob,
  downloadPdf,
  generatePdfOnServer,
  getPrintUsage,
  printPdf,
  type PrintUsageSnapshot,
} from '@/services/converter'
import {
  getLatestGeneratedPdf,
  saveLatestGeneratedPdf,
  type SavedGeneratedPdf,
} from '@/services/generatedPdfStore'
import './style.css'

type StoredPreview = {
  pages: Array<Omit<LocalPreviewPage, 'svg'> & { src: string }>
  warnings: string[]
  zplContent: string
}

const sampleZpl = `^XA
^PW1000
^LL1500
^FO30,30^GB940,1440,3^FS
^FO30,30^GB940,120,120^FS
^CF0,48
^FR
^FO70,108^FDSHOP EXPRESS | ETIQUETA DE ENVIO^FS
^FS

^CF0,34
^FO75,210^FDPEDIDO #EX-2048-7319^FS
^FO75,270^GB850,3,3^FS
^CF0,30
^FO75,335^FDDESTINATARIO^FS
^CF0,42
^FO75,395^FDMarina Exemplo^FS
^CF0,26
^FO75,445^FDRua das Flores, 123^FS
^FO75,485^FDBairro Modelo - Cidade Ficticia/BR^FS
^FO75,525^FDCEP 00000-000^FS
^FO75,585^GB850,3,3^FS

^CF0,28
^FO75,645^FDENVIO PADRAO^FS
^CF0,24
^FO75,690^FDPedido ficticio para demonstracao^FS
^FO75,735^FDVolume: 1 de 1^FS

^FO735,615^BQN,2,5^FDLA,https://theguilhermelima.github.io/theguilhermelima/^FS
^CF0,20
^FO705,825^FDESCANEIE PARA ACESSAR O LINK^FS
^FO75,885^GB850,3,3^FS

^CF0,28
^FO75,940^FDRASTREIO / CODIGO DE BARRAS^FS
^BY1,2,110
^FO90,1000^BCN,110,Y,N,N^FDhttps://theguilhermelima.github.io/theguilhermelima/^FS
^CF0,22
^FO75,1195^FDLOJA EXEMPLO - ETIQUETA FICTICIA^FS
^FO75,1245^FDPedido EX-2048-7319 | Obrigado pela compra!^FS
^XZ`

export default function Home() {
  const [zplCode, setZplCode] = useState(sampleZpl)
  const [sourceFileName, setSourceFileName] = useState('etiqueta.txt')
  const [sourceHistoryId, setSourceHistoryId] = useState<string | null>(null)
  const [previewResult, setPreviewResult] = useState<StoredPreview | null>(null)
  const [authenticatedUserId, setAuthenticatedUserId] = useState<string | null>(null)
  const [printUsage, setPrintUsage] = useState<PrintUsageSnapshot | null>(null)
  const [printUsageLoading, setPrintUsageLoading] = useState(false)
  const [printUsageError, setPrintUsageError] = useState<string | null>(null)
  const [pdfDensityDpmm, setPdfDensityDpmm] = useState<PdfDensityDpmm>(DEFAULT_PDF_DENSITY_DPMM)
  const [pdfQuality, setPdfQuality] = useState<PdfQuality>(DEFAULT_PDF_QUALITY)
  const [isConverting, setIsConverting] = useState(true)
  const [convertedAt, setConvertedAt] = useState<string | null>(null)
  const [conversionFailed, setConversionFailed] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false)
  const [outputMessage, setOutputMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [savedPdf, setSavedPdf] = useState<SavedGeneratedPdf | null>(null)
  const [savedPdfLoading, setSavedPdfLoading] = useState(false)
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false)
  const gutterRef = useRef<HTMLDivElement>(null)
  const authenticatedUserIdRef = useRef<string | null>(null)
  const printUsageRequestIdRef = useRef(0)
  const lineCount = zplCode.split('\n').length
  // Mantém a referência estável para as renderizações do editor não reiniciarem o timer do alerta.
  const dismissOutputMessage = useCallback(() => setOutputMessage(null), [])

  const handleAuthUserChange = useCallback((userId: string | null) => {
    // Renovação da sessão pode repetir o mesmo usuário ao voltar para a aba; não reinicia os carregamentos.
    if (authenticatedUserIdRef.current === userId) return
    authenticatedUserIdRef.current = userId

    // Invalida respostas antigas ao trocar de conta para não exibir a cota de outro usuário.
    printUsageRequestIdRef.current += 1
    setAuthenticatedUserId(userId)
    setPrintUsageLoading(Boolean(userId))
    setPrintUsageError(null)
    setPrintUsage(null)
    setPdfDensityDpmm(DEFAULT_PDF_DENSITY_DPMM)
    setPdfQuality(DEFAULT_PDF_QUALITY)
    setSavedPdf(null)
    setSavedPdfLoading(Boolean(userId))
    setIsPdfModalOpen(false)
  }, [])

  const refreshPrintUsage = useCallback(async () => {
    const requestId = ++printUsageRequestIdRef.current

    try {
      const snapshot = await getPrintUsage()
      if (requestId === printUsageRequestIdRef.current) {
        setPrintUsage(snapshot)
        setPrintUsageError(null)
      }
    } catch (error) {
      if (requestId === printUsageRequestIdRef.current) {
        console.error('Erro ao atualizar a cota de impressão:', error)
        setPrintUsageError(
          error instanceof Error
            ? error.message
            : 'Não foi possível consultar a cota no Supabase.',
        )
      }
    } finally {
      if (requestId === printUsageRequestIdRef.current) {
        setPrintUsageLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    if (!authenticatedUserId) return

    const requestId = ++printUsageRequestIdRef.current
    void getPrintUsage()
      .then((snapshot) => {
        if (requestId === printUsageRequestIdRef.current) {
          setPrintUsage(snapshot)
          setPrintUsageError(null)
        }
      })
      .catch((error: unknown) => {
        if (requestId === printUsageRequestIdRef.current) {
          console.error('Erro ao atualizar a cota de impressão:', error)
          setPrintUsageError(
            error instanceof Error
              ? error.message
              : 'Não foi possível consultar a cota no Supabase.',
          )
        }
      })
      .finally(() => {
        if (requestId === printUsageRequestIdRef.current) {
          setPrintUsageLoading(false)
        }
      })

    return () => {
      if (requestId === printUsageRequestIdRef.current) {
        printUsageRequestIdRef.current += 1
      }
    }
  }, [authenticatedUserId])

  useEffect(() => {
    if (!authenticatedUserId) return

    let isCurrent = true
    void getLatestGeneratedPdf(authenticatedUserId)
      .then((record) => {
        if (isCurrent) setSavedPdf(record)
      })
      .catch((error: unknown) => {
        if (isCurrent) {
          console.error('Erro ao carregar o último PDF salvo no navegador:', error)
          setOutputMessage({
            text: error instanceof Error
              ? error.message
              : 'Não foi possível carregar o último PDF salvo neste navegador.',
            error: true,
          })
        }
      })
      .finally(() => {
        if (isCurrent) setSavedPdfLoading(false)
      })

    return () => {
      isCurrent = false
    }
  }, [authenticatedUserId])

  useEffect(() => {
    let isCurrent = true
    const objectUrls: string[] = []
    const timeout = window.setTimeout(() => {
      void generateLocalPreview(zplCode)
        .then((result) => {
          if (!isCurrent) return
          const pages = result.pages.map(({ svg, ...page }) => {
            const src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
            objectUrls.push(src)
            return { ...page, src }
          })
          setPreviewResult({ pages, warnings: result.warnings, zplContent: zplCode })
          setConvertedAt(new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          }))
          setConversionFailed(false)
          setPreviewError(null)
        })
        .catch((error: unknown) => {
          if (!isCurrent) return
          console.error('Erro ao gerar a prévia SVG localmente:', error)
          setPreviewResult(null)
          setPreviewError(
            error instanceof Error ? error.message : 'Não foi possível gerar a prévia no navegador.',
          )
          setConversionFailed(true)
        })
        .finally(() => {
          if (isCurrent) setIsConverting(false)
        })
    }, 300)

    return () => {
      isCurrent = false
      window.clearTimeout(timeout)
      objectUrls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [zplCode])

  const closePdfModal = useCallback(() => setIsPdfModalOpen(false), [])

  async function handleGeneratePdf() {
    if (isGeneratingPdf || isConverting) return

    if (!authenticatedUserId) {
      setOutputMessage({ text: 'Entre na sua conta para gerar e salvar um PDF.', error: true })
      return
    }

    if (!zplCode.trim()) {
      setOutputMessage({ text: 'Insira um código ZPL para gerar um PDF.', error: true })
      return
    }

    setIsGeneratingPdf(true)
    setOutputMessage(null)

    try {
      const generatedPdf = await generatePdfOnServer({
        fileName: sourceFileName,
        zplContent: zplCode,
        sourceHistoryId,
        densityDpmm: pdfDensityDpmm,
        pdfQuality,
      })

      const newSavedPdf: SavedGeneratedPdf = {
        profileId: authenticatedUserId,
        pdf: generatedPdf.pdf,
        fileName: generatedPdf.fileName,
        pageCount: generatedPdf.pageCount,
        generatedAt: new Date().toISOString(),
      }

      let storageError: unknown = null
      try {
        await saveLatestGeneratedPdf(newSavedPdf)
      } catch (error) {
        storageError = error
        console.error('PDF autorizado, mas não foi possível persistir no IndexedDB:', error)
      }

      // A cota é reservada somente nesta geração; as ações posteriores usam este Blob local.
      setSavedPdf(newSavedPdf)
      setIsPdfModalOpen(true)
      void refreshPrintUsage()
      if (generatedPdf.historyId) {
        void completePrintJob(generatedPdf.historyId).catch((error: unknown) => {
          setOutputMessage({
            text: error instanceof Error
              ? `PDF gerado, mas não foi possível atualizar o histórico: ${error.message}`
              : 'PDF gerado, mas não foi possível atualizar o histórico.',
            error: true,
          })
        })
      }

      if (storageError) {
        setOutputMessage({
          text: `O PDF foi gerado e a cota foi contabilizada, mas não pôde ser salvo permanentemente: ${storageError instanceof Error ? storageError.message : 'erro de armazenamento local.'} Ele ficará disponível enquanto esta página permanecer aberta.`,
          error: true,
        })
      }
    } catch (error) {
      setOutputMessage({
        text: error instanceof Error
          ? error.message
          : 'Não foi possível gerar ou autorizar o PDF.',
        error: true,
      })
    } finally {
      setIsGeneratingPdf(false)
    }
  }

  function handlePrintSavedPdf() {
    if (!savedPdf) return

    try {
      printPdf(savedPdf.pdf)
      setIsPdfModalOpen(false)
    } catch (error) {
      setOutputMessage({
        text: error instanceof Error ? error.message : 'Não foi possível abrir o PDF para impressão.',
        error: true,
      })
    }
  }

  function handleDownloadSavedPdf() {
    if (!savedPdf) return

    try {
      downloadPdf(savedPdf.pdf, savedPdf.fileName)
      setIsPdfModalOpen(false)
    } catch (error) {
      setOutputMessage({
        text: error instanceof Error ? error.message : 'Não foi possível baixar o PDF salvo.',
        error: true,
      })
      return
    }
  }

  function handleReviewHistoryLabel(fileName: string, content: string, historyId: string) {
    setZplCode(content)
    setPreviewError(null)
    setSourceFileName(fileName)
    setSourceHistoryId(historyId)
    setIsConverting(content !== zplCode)
    setFileError(null)
    setOutputMessage(null)
  }

  const currentPreview = previewResult?.zplContent === zplCode ? previewResult : null
  const previewPages = currentPreview?.pages ?? []
  const highDensitiesBlocked = !printUsage
    || printUsageLoading
    || Boolean(printUsageError)
    || printUsage.planName.trim().toLowerCase() === 'free'

  return (
    <main className="workbench-shell">
      {isPdfModalOpen && savedPdf && (
        <PdfActionsModal
          savedPdf={savedPdf}
          onClose={closePdfModal}
          onPrint={handlePrintSavedPdf}
          onDownload={handleDownloadSavedPdf}
        />
      )}
      {outputMessage && (
        <AlertBanner
          message={outputMessage.text}
          isError={outputMessage.error}
          onClose={dismissOutputMessage}
        />
      )}
      <header className="workbench-header">
        <h1>Conversor <span>ZPL</span></h1>
        <div className="flex items-center gap-2">
          <LoginButton
            onReviewHistoryLabel={handleReviewHistoryLabel}
            onAuthUserChange={handleAuthUserChange}
          />
        </div>
      </header>

      <div className="workbench-container">
        <section className="workspace" aria-label="Conversor de código ZPL com prévia SVG gerada no navegador">
          <div className="work-panel">
            <div className="panel-heading">
              <div>
                <div className="panel-title-row"><Code2 aria-hidden="true" /><h2>Código ZPL</h2></div>
                <p>Cole o código da sua etiqueta</p>
              </div>
              <div className="panel-actions">
                <ZplFileUpload
                  onFileLoaded={(content, fileName) => {
                    setZplCode(content)
                    setPreviewError(null)
                    setSourceFileName(fileName)
                    setSourceHistoryId(null)
                    setIsConverting(content !== zplCode)
                    setFileError(null)
                    setOutputMessage(null)
                  }}
                  onError={setFileError}
                />
                <span className="panel-meta">{lineCount} {lineCount === 1 ? 'linha' : 'linhas'}</span>
              </div>
            </div>
            <div className="editor-frame">
              <div className="editor-gutter" aria-hidden="true" ref={gutterRef}>
                {Array.from({ length: lineCount }, (_, index) => <span key={index}>{index + 1}</span>)}
              </div>
              <textarea
                className="zpl-editor"
                aria-label="Código ZPL da etiqueta"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                onScroll={(event) => {
                  if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop
                }}
                value={zplCode}
                onChange={(event) => {
                  setIsConverting(true)
                  setPreviewError(null)
                  setZplCode(event.target.value)
                  setFileError(null)
                }}
              />
            </div>
          </div>

          <div className="load-control" aria-label="Geração automática da prévia SVG no navegador">
            <span className="load-label">CONVERSÃO <br/> AUTOMATICA</span>
            <span className="load-label"><ArrowLeftRight aria-hidden="true" /></span>
            <span className="load-hint" aria-live="polite">
              {isConverting
                ? <>convertendo...<br />aguarde</>
                : conversionFailed
                  ? <>falha na<br />conversão</>
                  : convertedAt
                    ? <>atualizado em<br />{convertedAt}</>
                    : <>aguardando<br />conversão</>}
            </span>
          </div>

          <div className="work-panel preview-panel">
            <div className="panel-heading">
              <div>
                <div className="panel-title-row"><ScanLine aria-hidden="true" /><h2>Prévia da etiqueta</h2></div>
                <p>SVG gerado no navegador com marca d’água</p>
              </div>
              <span className="preview-badge"><Eye aria-hidden="true" /> SVG marcado</span>
            </div>
            <div className="preview-stage">
              {previewPages.length > 0 ? (
                previewPages.map((page, index) => (
                  <div className="label-page" key={`label-${index}`}>
                    <Image
                      className="label-preview-image"
                      src={page.src}
                      alt={`Prévia com marca d’água da etiqueta ${index + 1}, ${page.labelWidth} por ${page.labelHeight} pontos`}
                      width={400}
                      height={600}
                      unoptimized
                    />
                    <div className="canvas-dimensions">
                      {previewPages.length > 1 ? `Etiqueta ${index + 1} · ` : ''}
                      {page.labelWidth} × {page.labelHeight} pontos
                    </div>
                  </div>
                ))
              ) : (
                <div className="empty-preview">
                  <div className="empty-icon"><RotateCw aria-hidden="true" /></div>
                  <strong>
                    {isConverting
                      ? 'Gerando prévia…'
                      : conversionFailed
                        ? 'Prévia indisponível'
                        : 'Aguardando código ZPL'}
                  </strong>
                  <span>
                    {isConverting
                      ? 'Convertendo o ZPL no navegador.'
                      : previewError ?? 'Insira um código ZPL para gerar a prévia.'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </section>

        <footer className="workbench-footer">
          <p>Sistema criado por <a 
          href="https://theguilhermelima.github.io/theguilhermelima/"
          className='text-destructive'
          >Guilherme Lima</a></p>
        </footer>

        <div className="export-actions" aria-label="Geração e revisão de PDF">
          <div className="pdf-options-row">
            <label className="pdf-option-control" htmlFor="pdf-density-dpmm">
              <span>Densidade de impressão</span>
              <select
                className="pdf-option-select"
                id="pdf-density-dpmm"
                value={pdfDensityDpmm}
                disabled={isGeneratingPdf}
                onChange={(event) => {
                  const value = Number(event.currentTarget.value)
                  if (isPdfDensityDpmm(value)) setPdfDensityDpmm(value)
                }}
                aria-describedby="pdf-density-help"
              >
                {PDF_DENSITIES.map(({ dpmm, dpi }) => (
                  <option
                    key={dpmm}
                    value={dpmm}
                    disabled={dpmm > 8 && highDensitiesBlocked}
                  >
                    {dpmm} dpmm ({dpi} dpi)
                  </option>
                ))}
              </select>
              <span className="pdf-density-help" id="pdf-density-help">
                {highDensitiesBlocked
                  ? '12 e 24 dpmm disponíveis nos planos pagos.'
                  : 'As opções escolhidas serão usadas no próximo PDF.'}
              </span>
            </label>
            <label className="pdf-option-control" htmlFor="pdf-quality">
              <span>Qualidade de impressão</span>
              <select
                className="pdf-option-select"
                id="pdf-quality"
                value={pdfQuality}
                disabled={isGeneratingPdf}
                onChange={(event) => {
                  if (isPdfQuality(event.currentTarget.value)) {
                    setPdfQuality(event.currentTarget.value)
                  }
                }}
              >
                {PDF_QUALITIES.map(({ value, label }) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="pdf-action-buttons">
            <button
              className="export-button disabled:cursor-not-allowed disabled:opacity-60"
              type="button"
              onClick={() => void handleGeneratePdf()}
              disabled={isConverting || isGeneratingPdf || savedPdfLoading}
            >
              <FileDown aria-hidden="true" />
              {isGeneratingPdf ? 'Gerando PDF...' : savedPdfLoading ? 'Carregando...' : 'Gerar PDF'}
            </button>
            <button
              className="export-button disabled:cursor-not-allowed disabled:opacity-60"
              type="button"
              onClick={() => setIsPdfModalOpen(true)}
              disabled={!savedPdf || savedPdfLoading}
            >
              <FileDown aria-hidden="true" />
              {savedPdfLoading ? 'Carregando último PDF...' : 'Rever último gerado'}
            </button>
          </div>
        </div>

        {authenticatedUserId && (
          <p className="print-usage-status" role="status" aria-live="polite">
            {printUsageLoading
              ? 'Consultando a cota no Supabase...'
              : printUsageError
                ? `Não foi possível sincronizar a cota: ${printUsageError}`
                : printUsage
                  ? `Cota no Supabase: ${printUsage.usedQuantity} de ${printUsage.printLimit} páginas usadas hoje; ${printUsage.remainingQuantity} páginas restantes.`
                  : 'Cota de impressão indisponível.'}
          </p>
        )}

        {currentPreview?.warnings.length
          ? <p className="conversion-warning" role="status">{currentPreview.warnings.join(' ')}</p>
          : null}
        {previewError && <p className="conversion-warning" role="alert">{previewError}</p>}
        {fileError && <p className="conversion-warning" role="alert">{fileError}</p>}
      </div>
    </main>
  )
}
