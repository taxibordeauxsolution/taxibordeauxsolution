'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { MapPin, Clock, Users, Euro, Calendar, Phone, Mail, Car, Navigation, CheckCircle, AlertCircle, Globe, Route, Loader2, Crosshair } from 'lucide-react'
import type { TripData, BookingData, ReservationData } from '../../types/booking'
import { isNightMinutes, parseHM } from '@/app/lib/pricing'
import { computePrice } from '@/app/lib/calculatePrice'
import EmailCaptureForm from './EmailCaptureForm'

const TAXI_PHONE = '+33 5 54 54 34 66'

const GOOGLE_MAPS_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || ''

// Calcul de Pâques (algorithme de Gauss) — retourne 'MM-DD' pour comparaison
function easterDate(year: number): Date {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month - 1, day)
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

function localNow() {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  }
}

function isPublicHoliday(date: Date): boolean {
  const year = date.getFullYear()
  const month = date.getMonth() + 1
  const day = date.getDate()
  const fixedHolidays = ['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25']
  const dateStr = `${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`
  if (fixedHolidays.includes(dateStr)) return true
  const easter = easterDate(year)
  const sameDay = (d: Date) => d.getMonth() === date.getMonth() && d.getDate() === date.getDate()
  return sameDay(addDays(easter, 1)) || sameDay(addDays(easter, 39)) || sameDay(addDays(easter, 50))
}

const LanguageSelector = React.memo(function LanguageSelector({
  language, onChange,
}: { language: string; onChange: (l: string) => void }) {
  return (
    <div className="flex items-center gap-2 bg-white border border-blue-200 rounded-full px-3 py-1.5 shadow-sm">
      <Globe className="w-4 h-4 text-blue-500 shrink-0" />
      <select
        value={language}
        onChange={(e) => onChange(e.target.value)}
        className="bg-transparent border-none outline-none text-sm font-medium text-gray-700 cursor-pointer"
      >
        <option value="fr">FR</option>
        <option value="en">EN</option>
        <option value="es">ES</option>
      </select>
    </div>
  )
})

const TaxiBookingHomePreview = () => {
  // États principaux
  const [step, setStep] = useState(1)
  const [loading, setLoading] = useState(false)
  const [language, setLanguage] = useState('fr')

  // Forfaits et config prix chargés depuis l'API
  const [forfaits, setForfaits] = useState<any[]>([])
  const [configPrix, setConfigPrix] = useState({
    priseEnCharge: 2.83,
    tarifKmJour: 2.16,
    tarifKmNuit: 3.24,
    fraisApproche: 7.20,
    courseMini: 28.00,
    courseMiniDe: 20.00,
    heureDebutNuit: '19:00',
    heureFinNuit: '07:00',
    remiseActive: false,
    remiseSeuilKm: 50,
    remisePourcentage: 10,
    suppApprocheActive: false,
    suppApprocheSeuilKm: 50,
    itineraireJour: 'rapide',
    itineraireNuit: 'court',
    tarifNuitDegressifActive: false,
    tarifNuitDegressifSeuilKm: 30,
    tarifNuitDegressifPrixKm: 2.50,
    tarifNuitDegressifMode: 'degressif',
    tarifJourDegressifActive: false,
    tarifJourDegressifSeuilKm: 30,
    tarifJourDegressifPrixKm: 1.80,
    tarifJourDegressifMode: 'degressif',
    tarifNuitMajoreActive: false,
    tarifNuitMajoreSeuilKm: 20,
    tarifNuitMajorePrixKm: 4.00,
    tarifJourMajoreActive: false,
    tarifJourMajoreSeuilKm: 20,
    tarifJourMajorePrixKm: 3.00,
    seuilKmCaptureLead: 25,
    captureLeadActive: true,
    affichagePrixUnique: false,
    joursOff: [] as string[],
    marcheLenteActive: false,
    tauxMarcheLente: 41.84,
    reservationFermeeActive: false,
    heureOuvertureResa: '07:00',
    heureFermetureResa: '23:00',
  })
  const [directionsService, setDirectionsService] = useState<any>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [validationAttempted, setValidationAttempted] = useState(false)
  const [step3ValidationAttempted, setStep3ValidationAttempted] = useState(false)
  const [leadFirstname, setLeadFirstname] = useState('')
  const [leadPhone, setLeadPhone] = useState('')
  const [leadEmail, setLeadEmail] = useState('')
  const [leadCaptureValidationAttempted, setLeadCaptureValidationAttempted] = useState(false)

  // Données du trajet
  const [tripData, setTripData] = useState<TripData>({
    from: '',
    to: '',
    fromCoords: null,
    toCoords: null,
    distance: 0,
    duration: 0,
    price: 0,
    priceDetails: {},
    routeInfo: null,
    serviceAreaValidation: { valid: true }
  })
  const [tollCost, setTollCost] = useState(0)
  const [marcheLenteCost, setMarcheLenteCost] = useState(0)
  const [prixAvantRemise, setPrixAvantRemise] = useState(0)
  const [prixSansDegressif, setPrixSansDegressif] = useState(0)
  const [nbVehicules, setNbVehicules] = useState(1)
  const [luggageSupplement, setLuggageSupplement] = useState(0)
  const [estimationId, setEstimationId] = useState<string | null>(null)
  const [leadMongoId, setLeadMongoId] = useState('')
  const [leadReservationId, setLeadReservationId] = useState('')
  const [frozenCapture, setFrozenCapture] = useState(false)

  // Aller-retour
  const [isAllerRetour, setIsAllerRetour] = useState(false)
  const [retourDate, setRetourDate] = useState('')
  const [retourTime, setRetourTime] = useState('')
  const [retourPrice, setRetourPrice] = useState(0)
  const [retourPriceDetails, setRetourPriceDetails] = useState<any>({})
  const [retourReservationId, setRetourReservationId] = useState('')

  const [bookingData, setBookingData] = useState<BookingData>(() => {
    const { date, time } = localNow()
    return {
      passengers: 1,
      luggage: 0,
      departureDate: date,
      departureTime: time,
      customerName: '',
      customerPhone: '',
      customerEmail: '',
      notes: '',
      language: 'fr'
    }
  })

  // Réservation créée
  const [reservation, setReservation] = useState<ReservationData | null>(null)

  // Références
  const fromInputRef = useRef<HTMLInputElement>(null)
  const toInputRef = useRef<HTMLInputElement>(null)
  const moduleRef = useRef<HTMLDivElement>(null)
  const mapsLoadedRef = useRef(false)
  const estimationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const calculateRouteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Dictionnaire de traductions complet
  const translations = {
    fr: {
      title: "Réservation Taxi Bordeaux",
      subtitle: "Service 24h/24 • Prise en charge rapide",
      step1Title: "Où souhaitez-vous aller ?",
      step1Subtitle: "Entrez votre point de départ et votre destination",
      fromPlaceholder: "Adresse départ (ex: Aéroport Bordeaux, Gare Saint-Jean)",
      toPlaceholder: "Adresse destination (ex: Place Comédie, Hôtel Intercontinental)",
      fromLabel: "Point de départ",
      toLabel: "Destination",
      calculatingRoute: "Calcul de l'itinéraire...",
      routeCalculated: "Itinéraire calculé",
      showMap: "Afficher la carte",
      hideMap: "Masquer la carte",
      distance: "Distance",
      duration: "Durée estimée",
      minutes: "minutes",
      continue: "Réserver",
      step2Title: "Détails de votre réservation",
      passengers: "Passagers",
      luggage: "Bagages",
      departureDate: "Date de départ",
      departureTime: "Heure de départ",
      priceEstimate: "Estimation du prix",
      totalPrice: "Prix Total",
      step3Title: "Vos coordonnées",
      fullName: "Nom complet",
      phone: "Téléphone",
      email: "Email (optionnel)",
      notes: "Informations complémentaires",
      confirmBooking: "Confirmer la réservation",
      bookingConfirmed: "Réservation confirmée !",
      newBooking: "Nouvelle réservation",
      back: "Retour",
      loading: "Chargement...",
      error: "Erreur",
      outOfServiceArea: "Zone hors service",
      estimatedPrice: "Prix estimé",
      bookingDetails: "Détails de votre réservation",
      reservationNumber: "Numéro de réservation",
      nextSteps: "Prochaines étapes",
      routeEstimate: "Estimation trajet",
      passengerSingular: "passager",
      passengerPlural: "passagers",
      luggageSingular: "bagage",
      luggagePlural: "bagages",
      priceFineWithDateTime: "💡 Prix affiné avec date et heure",
      tariffLabel: "Tarif",
      tariffApplied: "appliqué",
      step2Summary: "Résumé de votre réservation",
      step2Subtitle: "Vérifiez les détails avant de finaliser",
      journey: "Trajet",
      pickup: "Prise en charge",
      details: "Détails",
      totalPriceLabel: "Prix total",
      tripLabel: "Trajet :",
      distanceLabel: "Distance :",
      durationLabel: "Durée :",
      dateLabel: "Date :",
      timeLabel: "Heure :",
      passengersLabel: "Passagers :",
      luggageLabel: "Bagages :",
      clientLabel: "Client :",
      phoneLabel: "Téléphone :",
      priceLabel: "Prix :",
      pickupLabel: "Prise en charge :",
      emailConfirmation: "Email de confirmation",
      emailSent: "Envoyé à",
      emailFailed: "Échec d'envoi à",
      emailNone: "Aucun email fourni",
      bookNow: "Estimez et réservez",
      bookNowHighlight: "votre trajet",
      officialPrices: "✓ Prix officiels 2026 • Service 24h/24",
      requiredFields: "Les champs marqués d'un * sont obligatoires",
      selectAddresses: "Sélectionnez les adresses",
      dateTimeRequired: "Date et heure requises",
      calculatingPrice: "Calcul en cours...",
      notesPlaceholder: "N° de vol, n° de train, siège bébé, accessibilité, etc.",
      pickupOn: "Le",
      pickupAt: "à",
      tariffNight: "Nuit",
      tariffDay: "Jour",
      tariffMixed: "Mixte",
      tariffHoliday: "Férié",
      tariffSunday: "Dimanche",
      bookNowBtn: "Réserver maintenant",
      nextStep1: "Votre réservation a bien été enregistrée",
      nextStep2: "Vous recevrez un email de confirmation avec les détails",
      nextStep3: "Pour toute modification, appelez le",
    },
    en: {
      title: "Taxi Bordeaux Solution",
      subtitle: "Online booking • 24/7 service",
      step1Title: "Where would you like to go?",
      step1Subtitle: "Enter your pickup and destination address",
      fromPlaceholder: "Pickup address (e.g., Bordeaux Airport, Saint-Jean Station)",
      toPlaceholder: "Destination address (e.g., Place de la Comédie, Hotel...)",
      fromLabel: "Pickup point",
      toLabel: "Destination",
      calculatingRoute: "Calculating route...",
      routeCalculated: "Route calculated",
      showMap: "Show map",
      hideMap: "Hide map",
      distance: "Distance",
      duration: "Estimated time",
      minutes: "minutes",
      continue: "Book now",
      step2Title: "Your booking details",
      passengers: "Passengers",
      luggage: "Luggage",
      departureDate: "Departure date",
      departureTime: "Departure time",
      priceEstimate: "Price estimate",
      totalPrice: "Total Price",
      step3Title: "Your details",
      fullName: "Full name",
      phone: "Phone",
      email: "Email (optional)",
      notes: "Additional information",
      confirmBooking: "Confirm booking",
      bookingConfirmed: "Booking confirmed!",
      newBooking: "New booking",
      back: "Back",
      loading: "Loading...",
      error: "Error",
      outOfServiceArea: "Out of service area",
      estimatedPrice: "Estimated price",
      bookingDetails: "Your booking details",
      reservationNumber: "Reservation number",
      nextSteps: "Next steps",
      routeEstimate: "Route estimate",
      passengerSingular: "passenger",
      passengerPlural: "passengers",
      luggageSingular: "bag",
      luggagePlural: "bags",
      priceFineWithDateTime: "💡 Price refined with date and time",
      tariffLabel: "Rate",
      tariffApplied: "applied",
      step2Summary: "Your booking summary",
      step2Subtitle: "Check details before finalizing",
      journey: "Journey",
      pickup: "Pickup",
      details: "Details",
      totalPriceLabel: "Total price",
      tripLabel: "Journey:",
      distanceLabel: "Distance:",
      durationLabel: "Duration:",
      dateLabel: "Date:",
      timeLabel: "Time:",
      passengersLabel: "Passengers:",
      luggageLabel: "Bags:",
      clientLabel: "Customer:",
      phoneLabel: "Phone:",
      priceLabel: "Price:",
      pickupLabel: "Pickup:",
      emailConfirmation: "Confirmation email",
      emailSent: "Sent to",
      emailFailed: "Failed to send to",
      emailNone: "No email provided",
      bookNow: "Estimate and book",
      bookNowHighlight: "your trip",
      officialPrices: "✓ Official 2026 rates • 24/7 service",
      requiredFields: "Fields marked with * are required",
      selectAddresses: "Select addresses",
      dateTimeRequired: "Date and time required",
      calculatingPrice: "Calculating...",
      notesPlaceholder: "Flight number, train number, baby seat, accessibility, etc.",
      pickupOn: "On",
      pickupAt: "at",
      tariffNight: "Night",
      tariffDay: "Day",
      tariffMixed: "Mixed",
      tariffHoliday: "Holiday",
      tariffSunday: "Sunday",
      bookNowBtn: "Book now",
      nextStep1: "Your booking has been confirmed",
      nextStep2: "You will receive a confirmation email with the details",
      nextStep3: "For any changes, call",
    },
    es: {
      title: "Taxi Bordeaux Solution",
      subtitle: "Reserva online • Servicio 24h/24",
      step1Title: "¿A dónde quiere ir?",
      step1Subtitle: "Introduzca su punto de recogida y destino",
      fromPlaceholder: "Dirección de recogida (ej: Aeropuerto Burdeos, Estación Saint-Jean)",
      toPlaceholder: "Dirección de destino (ej: Place de la Comédie, Hotel...)",
      fromLabel: "Punto de recogida",
      toLabel: "Destino",
      calculatingRoute: "Calculando ruta...",
      routeCalculated: "Ruta calculada",
      showMap: "Mostrar mapa",
      hideMap: "Ocultar mapa",
      distance: "Distancia",
      duration: "Tiempo estimado",
      minutes: "minutos",
      continue: "Reservar",
      step2Title: "Detalles de su reserva",
      passengers: "Pasajeros",
      luggage: "Equipaje",
      departureDate: "Fecha de salida",
      departureTime: "Hora de salida",
      priceEstimate: "Estimación del precio",
      totalPrice: "Precio Total",
      step3Title: "Sus datos",
      fullName: "Nombre completo",
      phone: "Teléfono",
      email: "Email (opcional)",
      notes: "Información adicional",
      confirmBooking: "Confirmar reserva",
      bookingConfirmed: "¡Reserva confirmada!",
      newBooking: "Nueva reserva",
      back: "Volver",
      loading: "Cargando...",
      error: "Error",
      outOfServiceArea: "Fuera del área de servicio",
      estimatedPrice: "Precio estimado",
      bookingDetails: "Detalles de su reserva",
      reservationNumber: "Número de reserva",
      nextSteps: "Próximos pasos",
      routeEstimate: "Estimación del trayecto",
      passengerSingular: "pasajero",
      passengerPlural: "pasajeros",
      luggageSingular: "equipaje",
      luggagePlural: "equipajes",
      priceFineWithDateTime: "💡 Precio ajustado con fecha y hora",
      tariffLabel: "Tarifa",
      tariffApplied: "aplicada",
      step2Summary: "Resumen de su reserva",
      step2Subtitle: "Verifique los detalles antes de finalizar",
      journey: "Trayecto",
      pickup: "Recogida",
      details: "Detalles",
      totalPriceLabel: "Precio total",
      tripLabel: "Trayecto:",
      distanceLabel: "Distancia:",
      durationLabel: "Duración:",
      dateLabel: "Fecha:",
      timeLabel: "Hora:",
      passengersLabel: "Pasajeros:",
      luggageLabel: "Equipajes:",
      clientLabel: "Cliente:",
      phoneLabel: "Teléfono:",
      priceLabel: "Precio:",
      pickupLabel: "Recogida:",
      emailConfirmation: "Email de confirmación",
      emailSent: "Enviado a",
      emailFailed: "Error al enviar a",
      emailNone: "No se proporcionó email",
      bookNow: "Estime y reserve",
      bookNowHighlight: "su trayecto",
      officialPrices: "✓ Tarifas oficiales 2026 • Servicio 24h/24",
      requiredFields: "Los campos marcados con * son obligatorios",
      selectAddresses: "Seleccione las direcciones",
      dateTimeRequired: "Fecha y hora requeridas",
      calculatingPrice: "Calculando...",
      notesPlaceholder: "N° de vuelo, n° de tren, silla de bebé, accesibilidad, etc.",
      pickupOn: "El",
      pickupAt: "a las",
      tariffNight: "Noche",
      tariffDay: "Día",
      tariffMixed: "Mixta",
      tariffHoliday: "Festivo",
      tariffSunday: "Domingo",
      bookNowBtn: "Reservar ahora",
      nextStep1: "Su reserva ha sido confirmada",
      nextStep2: "Recibirá un email de confirmación con los detalles",
      nextStep3: "Para cualquier cambio, llame al",
    }
  }

  const needsCapture = configPrix.captureLeadActive && tripData.distance >= configPrix.seuilKmCaptureLead && configPrix.seuilKmCaptureLead > 0
  const totalSteps = (step > 1 ? frozenCapture : needsCapture) ? 5 : 4

  const t = (key: string) => translations[language as keyof typeof translations]?.[key as keyof typeof translations.fr] || key

  const dateLocale = language === 'en' ? 'en-GB' : language === 'es' ? 'es-ES' : 'fr-FR'

  const getTariffLabel = (type: string) => {
    const map: Record<string, string> = {
      'Nuit': t('tariffNight'),
      'Jour': t('tariffDay'),
      'Mixte': t('tariffMixed'),
      'Férié': t('tariffHoliday'),
      'Dimanche': t('tariffSunday'),
    }
    return map[type] || type
  }

  const handleLanguageChange = useCallback((lang: string) => {
    setLanguage(lang)
    setBookingData(prev => ({ ...prev, language: lang }))
  }, [])

  // Initialisation DirectionsService + autocompletes (sans Map ni Renderer — économie API et perf)
  const initializeMaps = useCallback(() => {
    const google = (window as any).google
    if (!google?.maps) return

    setDirectionsService(new google.maps.DirectionsService())

    const bordeauxBounds = new google.maps.LatLngBounds(
      new google.maps.LatLng(44.7, -0.7),
      new google.maps.LatLng(44.9, -0.4)
    )
    const autocompleteOpts = {
      componentRestrictions: { country: 'fr' },
      bounds: bordeauxBounds,
      types: ['establishment', 'geocode'],
      strictBounds: false,
    }

    const setupAutocomplete = (inputEl: HTMLInputElement | null, field: 'from' | 'to', coordsField: 'fromCoords' | 'toCoords') => {
      if (!inputEl) return
      const ac = new google.maps.places.Autocomplete(inputEl, autocompleteOpts)
      ac.addListener('place_changed', () => {
        const place = ac.getPlace()
        const isAirport = place.types?.includes('airport') ||
          (place.name || '').toLowerCase().includes('aéroport') ||
          (place.name || '').toLowerCase().includes('aeroport')
        const rawLabel = isAirport
          ? (place.name || place.formatted_address || '')
          : (place.formatted_address || place.name || '')
        const displayLabel = /bordeaux/i.test(rawLabel) && isAirport
          ? 'Aéroport de Bordeaux-Mérignac'
          : rawLabel
        if (place.geometry) {
          setTripData(prev => ({
            ...prev,
            [field]: displayLabel || (prev as any)[field],
            [coordsField]: { lat: place.geometry.location.lat(), lng: place.geometry.location.lng() },
          } as any))
        } else {
          const query = place.name || inputEl.value || ''
          if (query) {
            new google.maps.Geocoder().geocode({ address: query, region: 'FR' }, (results: any, status: string) => {
              if (status === 'OK' && results[0]) {
                const loc = results[0].geometry.location
                setTripData(prev => ({
                  ...prev,
                  [field]: results[0].formatted_address,
                  [coordsField]: { lat: loc.lat(), lng: loc.lng() },
                } as any))
                inputEl.value = results[0].formatted_address
              }
            })
          }
        }
      })
    }

    setupAutocomplete(fromInputRef.current, 'from', 'fromCoords')
    setupAutocomplete(toInputRef.current, 'to', 'toCoords')
  }, [])

  // Chargement lazy : déclenché au premier focus sur un champ d'adresse
  const loadGoogleMapsLazy = useCallback((): Promise<void> => {
    if ((window as any).google?.maps) {
      if (!mapsLoadedRef.current) { mapsLoadedRef.current = true; initializeMaps() }
      return Promise.resolve()
    }
    if (mapsLoadedRef.current) {
      // Script déjà en cours de chargement — attendre
      return new Promise((resolve, reject) => {
        const check = setInterval(() => {
          if ((window as any).google?.maps) { clearInterval(check); resolve() }
        }, 100)
        setTimeout(() => { clearInterval(check); reject(new Error('timeout')) }, 10000)
      })
    }
    mapsLoadedRef.current = true
    return new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_API_KEY}&libraries=places&language=fr&region=FR`
      script.async = true
      script.defer = true
      script.onload = () => { initializeMaps(); resolve() }
      script.onerror = () => {
        mapsLoadedRef.current = false
        setError('Impossible de charger l\'autocomplétion d\'adresses. Vérifiez votre connexion.')
        reject(new Error('load failed'))
      }
      document.head.appendChild(script)
    })
  }, [initializeMaps])

  // Cleanup des debounces à l'unmount
  useEffect(() => {
    return () => {
      if (estimationTimerRef.current) clearTimeout(estimationTimerRef.current)
      if (calculateRouteTimerRef.current) clearTimeout(calculateRouteTimerRef.current)
    }
  }, [])

  // Chargement des forfaits et config prix depuis l'API
  useEffect(() => {
    fetch('/api/public/forfaits')
      .then(r => r.json())
      .then(d => { if (d.success) setForfaits(d.data) })
      .catch(() => {})

    fetch('/api/public/prix')
      .then(r => r.json())
      .then(d => { if (d.success) setConfigPrix(prev => ({ ...prev, ...d.data })) })
      .catch(() => {})
  }, [])

  // Pré-remplissage depuis les paramètres URL (pont depuis l'admin)
  // Charge Maps eagerly si des adresses sont passées en params
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const fromParam  = params.get('from')
    const toParam    = params.get('to')
    const nameParam  = params.get('name')
    const phoneParam = params.get('phone')
    const emailParam = params.get('email')

    if (!fromParam && !toParam && !nameParam && !phoneParam && !emailParam) return

    if (nameParam || phoneParam || emailParam) {
      setBookingData(prev => ({
        ...prev,
        customerName:  nameParam  || prev.customerName,
        customerPhone: phoneParam || prev.customerPhone,
        customerEmail: emailParam || prev.customerEmail,
      }))
    }

    if (fromParam || toParam) {
      loadGoogleMapsLazy().then(() => {
        const geocoder = new (window as any).google.maps.Geocoder()
        const geocode = (
          address: string,
          field: 'from' | 'to',
          coordsField: 'fromCoords' | 'toCoords',
          inputEl: HTMLInputElement | null
        ) => {
          geocoder.geocode({ address, region: 'FR' }, (results: any, status: string) => {
            if (status === 'OK' && results[0]) {
              const loc = results[0].geometry.location
              const formatted = results[0].formatted_address
              setTripData(prev => ({
                ...prev,
                [field]: formatted,
                [coordsField]: { lat: loc.lat(), lng: loc.lng() },
              } as any))
              if (inputEl) inputEl.value = formatted
            }
          })
        }
        if (fromParam) geocode(fromParam, 'from', 'fromCoords', fromInputRef.current)
        if (toParam)   geocode(toParam,   'to',   'toCoords',   toInputRef.current)
      }).catch(() => {})
    }
  }, [loadGoogleMapsLazy])

  // Calcul de l'itinéraire (distance/durée) — pas d'affichage carte, juste les data
  const calculateRoute = useCallback(() => {
    if (!directionsService || !tripData.fromCoords || !tripData.toCoords) return

    if (calculateRouteTimerRef.current) clearTimeout(calculateRouteTimerRef.current)
    calculateRouteTimerRef.current = setTimeout(() => {
    setLoading(true)
    setError('')

    const deptMin = parseHM(bookingData.departureTime, 0)
    const nightStartMin = parseHM(configPrix.heureDebutNuit, 19 * 60)
    const nightEndMin = parseHM(configPrix.heureFinNuit, 7 * 60)
    const isNight = isNightMinutes(deptMin, nightStartMin, nightEndMin)
    const modeItineraire = isNight ? configPrix.itineraireNuit : configPrix.itineraireJour

    directionsService.route({
      origin: tripData.fromCoords,
      destination: tripData.toCoords,
      travelMode: (window as any).google.maps.TravelMode.DRIVING,
      avoidHighways: modeItineraire === 'court',
      avoidTolls: false,
      unitSystem: (window as any).google.maps.UnitSystem.METRIC,
      provideRouteAlternatives: true,
      region: 'FR',
      drivingOptions: {
        departureTime: (() => {
          if (bookingData.departureDate && bookingData.departureTime) {
            const d = new Date(bookingData.departureDate + 'T' + bookingData.departureTime)
            if (!isNaN(d.getTime()) && d > new Date()) return d
          }
          return new Date()
        })(),
        trafficModel: 'bestguess',
      },
    }, (result: any, status: string) => {
      setLoading(false)

      if (status === 'OK' && result.routes[0]) {
        // Prendre la route la plus rapide parmi les alternatives
        const fastestRoute = result.routes.reduce((best: any, r: any) =>
          (r.legs[0]?.duration?.value || Infinity) < (best.legs[0]?.duration?.value || Infinity) ? r : best
        , result.routes[0])
        const route = fastestRoute.legs[0]
        const distance = (route.distance?.value || 0) / 1000
        const duration = (route.duration?.value || 0) / 60
        const durationInTraffic = (route.duration_in_traffic?.value || 0) / 60

        setTripData(prev => ({
          ...prev,
          distance,
          duration,
          durationInTraffic: durationInTraffic > 0 ? durationInTraffic : undefined,
          routeInfo: null,
          serviceAreaValidation: { valid: true },
        }))

        // Estimation péages (asynchrone, ne bloque pas l'affichage)
        fetch('/api/toll-estimate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ origin: tripData.fromCoords, destination: tripData.toCoords }),
        })
          .then(r => r.json())
          .then(d => setTollCost(d.tollCost || 0))
          .catch(() => setTollCost(0))
      } else {
        setError("Impossible de calculer l'itinéraire")
      }
    })
    }, 500)
  }, [directionsService, tripData.fromCoords, tripData.toCoords, bookingData.departureDate, bookingData.departureTime, configPrix.itineraireJour, configPrix.itineraireNuit, configPrix.heureDebutNuit, configPrix.heureFinNuit])

  // Calcul automatique dès que les adresses sont disponibles
  useEffect(() => {
    if (tripData.fromCoords && tripData.toCoords && directionsService) {
      calculateRoute()
    }
  }, [tripData.fromCoords, tripData.toCoords, directionsService, calculateRoute])

  // Recalcul du prix à chaque changement de distance, durée, date ou heure — sans rappel Google Maps
  useEffect(() => {
    if (tripData.distance <= 0 || tripData.duration <= 0) return

    let pickupDate: Date | null = null
    if (bookingData.departureDate && bookingData.departureTime) {
      const d = new Date(bookingData.departureDate + 'T' + bookingData.departureTime)
      if (!isNaN(d.getTime())) pickupDate = d
    }

    const result = computePrice(
      tripData.distance,
      tripData.duration,
      pickupDate,
      configPrix as any,
      forfaits,
      tripData.fromCoords,
      tripData.toCoords,
      tollCost,
      tripData.durationInTraffic || 0,
    )

    const nbVehiculesCurrent = Math.ceil(bookingData.passengers / 4)
    const luggageSupplementCurrent = Math.max(0, bookingData.luggage - nbVehiculesCurrent * 4) * 2

    setNbVehicules(nbVehiculesCurrent)
    setLuggageSupplement(luggageSupplementCurrent)
    setMarcheLenteCost(result.marcheLenteCost)

    // Prix barré dégressif (remise appliquée dessus si les deux sont actifs)
    if (result.priceBeforeDegressif > 0 && !result.isForfait) {
      const prixBarre = result.priceBeforeRemise > 0
        ? Math.round(result.priceBeforeDegressif * (1 - configPrix.remisePourcentage / 100) * 100) / 100
        : result.priceBeforeDegressif
      setPrixSansDegressif(Math.round(prixBarre * nbVehiculesCurrent * 100) / 100)
    } else {
      setPrixSansDegressif(0)
    }
    setPrixAvantRemise(result.priceBeforeRemise > 0 ? Math.round(result.priceBeforeRemise * nbVehiculesCurrent * 100) / 100 : 0)

    const approachFees = (configPrix.suppApprocheActive && tripData.distance >= configPrix.suppApprocheSeuilKm) ? 0 : configPrix.fraisApproche
    const finalPrice = Math.round((result.totalPrice * nbVehiculesCurrent + luggageSupplementCurrent) * 100) / 100

    setTripData(prev => ({
      ...prev,
      price: finalPrice,
      priceDetails: {
        basePrice: Math.round((result.totalPrice - approachFees - tollCost - result.marcheLenteCost) * 100) / 100,
        approachFees,
        totalPrice: finalPrice,
        tariffType: result.tariffType,
        priseEnCharge: configPrix.priseEnCharge,
        isNight: result.isNight,
        isHoliday: result.isHoliday,
        isSunday: result.isSunday,
        isForfait: result.isForfait,
      }
    }))

    const fourchetteTrack = result.isForfait || configPrix.affichagePrixUnique || nbVehiculesCurrent > 1
      ? null
      : result.fourchette

    if (estimationTimerRef.current) clearTimeout(estimationTimerRef.current)
    const snapshot = { from: tripData.from, to: tripData.to, distance: tripData.distance, duration: tripData.duration, finalPrice, tariffType: result.tariffType, isForfait: result.isForfait, departureDateIso: pickupDate ? pickupDate.toISOString() : null, fourchetteTrack }
    estimationTimerRef.current = setTimeout(() => {
      if (typeof window !== 'undefined' && (window as any).gtag) {
        (window as any).gtag('event', 'estimation_prix', {
          event_category: 'estimation',
          from: snapshot.from, to: snapshot.to,
          distance: snapshot.distance, duration: snapshot.duration,
          price: snapshot.finalPrice, tariff_type: snapshot.tariffType,
          is_forfait: snapshot.isForfait,
        })
      }
      const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
      fetch('/api/estimations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: snapshot.from, to: snapshot.to,
          distance: snapshot.distance, duration: snapshot.duration,
          price: snapshot.finalPrice, fourchette: snapshot.fourchetteTrack,
          tariffType: snapshot.tariffType, isForfait: snapshot.isForfait,
          departureDate: snapshot.departureDateIso,
          utmSource: urlParams?.get('utm_source') || null,
          utmMedium: urlParams?.get('utm_medium') || null,
          utmCampaign: urlParams?.get('utm_campaign') || null,
        }),
      })
        .then(r => r.json())
        .then(d => { if (d.id) setEstimationId(d.id) })
        .catch(() => {})
    }, 800)
  }, [tripData.distance, tripData.duration, tripData.durationInTraffic, tripData.fromCoords, tripData.toCoords, bookingData.departureDate, bookingData.departureTime, bookingData.passengers, bookingData.luggage, forfaits, configPrix, tollCost])

  // Calcul prix du retour à chaque changement de date/heure retour
  useEffect(() => {
    if (!isAllerRetour || !retourDate || !retourTime || tripData.distance === 0) {
      setRetourPrice(0); return
    }
    const pickupDate = new Date(retourDate + 'T' + retourTime)
    if (isNaN(pickupDate.getTime())) { setRetourPrice(0); return }
    const result = computePrice(
      tripData.distance, tripData.duration, pickupDate, configPrix as any,
      forfaits, tripData.toCoords, tripData.fromCoords, tollCost, 0
    )
    const nbV = Math.ceil(bookingData.passengers / 4)
    const lugSup = Math.max(0, bookingData.luggage - nbV * 4) * 2
    const fp = Math.round((result.totalPrice * nbV + lugSup) * 100) / 100
    setRetourPrice(fp)
    setRetourPriceDetails({ tariffType: result.tariffType, isForfait: result.isForfait, totalPrice: fp })
  }, [isAllerRetour, retourDate, retourTime, tripData.distance, tripData.duration, tripData.toCoords, tripData.fromCoords, bookingData.passengers, bookingData.luggage, forfaits, configPrix, tollCost])

  const [jourOffError, setJourOffError] = useState('')

  const handleBookingChange = (field: keyof BookingData, value: any) => {
    if (field === 'departureDate' && configPrix.joursOff.includes(value)) {
      setJourOffError(`Nous sommes indisponibles ce jour-là. Merci de choisir une autre date ou de nous appeler au ${TAXI_PHONE}.`)
      return
    }
    if (field === 'departureDate') setJourOffError('')
    setBookingData(prev => ({ ...prev, [field]: value }))
  }

  // Fonction pour ajuster le scroll de manière intelligente (solution robuste)
  const scrollToModule = () => {
    // Solution double : setTimeout + scrollIntoView (plus fiable selon recherches web)
    setTimeout(() => {
      const reservationElement = document.getElementById('reservation-title')
      if (reservationElement) {
        reservationElement.scrollIntoView({ 
          behavior: 'smooth', 
          block: 'start' 
        })
      } else if (moduleRef.current) {
        // Fallback vers l'ancienne méthode
        const element = moduleRef.current
        const rect = element.getBoundingClientRect()
        const isVisible = rect.top >= 0 && rect.bottom <= window.innerHeight
        
        if (!isVisible) {
          const offsetTop = element.offsetTop - 100
          window.scrollTo({
            top: Math.max(0, offsetTop),
            behavior: 'smooth'
          })
        }
      }
    }, 0) // 0ms delay comme recommandé dans les recherches
  }

  // Soumission de la réservation avec envoi d'email
  const submitReservation = async () => {
    setLoading(true)
    setError('')

    try {
      const rand = Math.random().toString(36).substring(2, 6).toUpperCase()
      // Si lead déjà créé (longue distance), réutiliser son ID pour éviter le doublon en base
      const reservationId = leadReservationId || ('TBS-' + Date.now().toString().slice(-6) + '-' + rand)
      const pickupTime = new Date(bookingData.departureDate + 'T' + bookingData.departureTime)
      
      const reservationData = {
        reservationId: reservationId,
        customer: {
          name: bookingData.customerName,
          phone: bookingData.customerPhone,
          email: bookingData.customerEmail
        },
        trip: {
          from: { address: tripData.from },
          to: { address: tripData.to },
          distance: tripData.distance,
        },
        pricing: {
          totalPrice: tripData.price,
          priceDetails: tripData.priceDetails,
          prixBarreDegressif: prixSansDegressif > 0 ? prixSansDegressif : null,
          fourchette: (tripData.priceDetails?.isForfait || prixSansDegressif > 0 || configPrix.affichagePrixUnique || nbVehicules > 1)
            ? null
            : tripData.price <= configPrix.courseMini
              ? { de: configPrix.courseMiniDe || 0, a: configPrix.courseMini || 0 }
              : { de: (tripData.price || 0) - (configPrix.fraisApproche || 0), a: tripData.price || 0 }
        },
        bookingDetails: {
          passengers: bookingData.passengers,
          luggage: bookingData.luggage,
          notes: bookingData.notes,
          nbVehicules,
          luggageSupplement,
        },
        estimatedPickupTime: pickupTime.toLocaleString('fr-FR', {
          timeZone: 'Europe/Paris',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        }),
        next_steps: [
          t('nextStep1'),
          t('nextStep2'),
          `${t('nextStep3')} ${TAXI_PHONE}`,
        ]
      }

      // Sauvegarde en base + Google Calendar — ON ATTEND ET ON VÉRIFIE
      let resaSaved = false
      try {
        const resaRes = await fetch('/api/reservations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...reservationData,
            pickupDate: pickupTime.toISOString(),
            leadMongoId: leadMongoId || undefined,
          })
        })
        resaSaved = resaRes.ok
      } catch {
        resaSaved = false
      }

      if (!resaSaved) {
        setError(`Erreur de sauvegarde de votre réservation. Merci d'appeler le ${TAXI_PHONE} pour confirmer.`)
        setLoading(false)
        return
      }

      // Notification Telegram (fire-and-forget OK : c'est juste une notif interne)
      fetch('/api/notify-telegram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'reservation', payload: reservationData })
      }).catch(() => {})

      // Envoi de l'email — toujours envoyer pour notifier l'entreprise,
      // même si le client n'a pas fourni d'email
      let emailSent = false
      try {
        const emailResponse = await fetch('/api/send-confirmation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(reservationData)
        })
        const emailJson = await emailResponse.json().catch(() => ({}))
        emailSent = emailResponse.ok && !!emailJson.clientEmailId
      } catch (emailError) {
        console.warn('Erreur envoi email:', emailError)
      }

      // Réservation retour (si aller-retour)
      let savedRetourId = ''
      if (isAllerRetour && retourDate && retourTime && retourPrice > 0) {
        try {
          const rand2 = Math.random().toString(36).substring(2, 6).toUpperCase()
          savedRetourId = 'TBS-' + (Date.now() + 1).toString().slice(-6) + '-' + rand2
          const retourPickup = new Date(retourDate + 'T' + retourTime)
          await fetch('/api/reservations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              reservationId: savedRetourId,
              customer: reservationData.customer,
              trip: { from: { address: tripData.to }, to: { address: tripData.from }, distance: tripData.distance },
              pricing: { totalPrice: retourPrice, priceDetails: retourPriceDetails },
              bookingDetails: { passengers: bookingData.passengers, luggage: bookingData.luggage, notes: `Retour de ${reservationId}`, nbVehicules, luggageSupplement },
              pickupDate: retourPickup.toISOString(),
              notes: `Retour de ${reservationId}`,
            })
          })
          setRetourReservationId(savedRetourId)
          fetch('/api/notify-telegram', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'reservation', payload: {
              ...reservationData,
              reservationId: savedRetourId,
              trip: { from: { address: tripData.to }, to: { address: tripData.from }, distance: tripData.distance },
              pricing: { totalPrice: retourPrice },
              estimatedPickupTime: retourPickup.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
            }})
          }).catch(() => {})
        } catch { /* retour non bloquant */ }
      }

      setReservation({...reservationData, emailSent})
      const successMessage = bookingData.customerEmail && emailSent
        ? `Réservation confirmée ! Numéro : ${reservationId}${savedRetourId ? ` + retour ${savedRetourId}` : ''}. Email de confirmation envoyé.`
        : `Réservation confirmée ! Numéro : ${reservationId}${savedRetourId ? ` + retour ${savedRetourId}` : ''}`
      setSuccess(successMessage)
      setStep(totalSteps)

      if (typeof window !== 'undefined' && (window as any).gtag) {
        (window as any).gtag('event', 'funnel_step', { event_category: 'funnel', step: 'confirmed', price: tripData.price, from: tripData.from?.split(',')[0], to: tripData.to?.split(',')[0] })
        // Conversion Google Ads « Formulaire de resa » — une seule par réservation (aller-retour compris)
        ;(window as any).gtag('event', 'conversion', {
          send_to: 'AW-16903067402/0liaCJ7rw50cEIqugfw-',
          value: 1.0,
          currency: 'EUR',
          transaction_id: reservationId,
        })
      }
      
      // Solution robuste pour le scroll après confirmation (fix problème navigateurs Chrome/Chromium)
      setTimeout(() => {
        const reservationElement = document.getElementById('reservation-title')
        if (reservationElement) {
          // Méthode 1: scrollIntoView avec setTimeout (solution la plus fiable selon recherches)
          reservationElement.scrollIntoView({ 
            behavior: 'smooth', 
            block: 'center' 
          })
        } else {
          // Méthode de fallback: scroll manuel si l'élément n'est pas trouvé
          window.scrollTo({
            top: 0,
            behavior: 'smooth'
          })
        }
      }, 100)

    } catch (error) {
      console.error('Erreur soumission réservation:', error)
      setError('Erreur lors de la création de la réservation. Veuillez réessayer.')
    } finally {
      setLoading(false)
    }
  }

  // Interface étape 1 avec toutes les infos nécessaires pour le calcul de prix
  const renderStep1 = () => (
    <div className="space-y-3">

      {/* Messages d'erreur */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center gap-3">
          <AlertCircle className="text-red-600 shrink-0" size={20} />
          <p className="text-red-800">{error}</p>
        </div>
      )}

      {/* Formulaire complet */}
      <div className="grid gap-4">
        {/* Colonne gauche - Formulaire */}
        <div className="space-y-3 min-w-0">

          {/* Date et heure */}
          <div className="grid grid-cols-2 gap-2 sm:gap-4">
            <div className="min-w-0 overflow-hidden">
              <label className="block text-sm font-medium text-gray-800 mb-2 truncate">
                <Calendar className="inline w-4 h-4 mr-1 shrink-0" />
                {t('departureDate')}
                {validationAttempted && !bookingData.departureDate && <span className="text-red-500 ml-1">*</span>}
              </label>
              <input
                type="date"
                value={bookingData.departureDate}
                onChange={(e) => handleBookingChange('departureDate', e.target.value)}
                min={localNow().date}
                className={`w-full min-w-0 p-2 sm:p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 text-xs sm:text-base text-gray-900 ${jourOffError ? 'border-red-500' : 'border-gray-300'}`}
                required
              />
              {jourOffError && <p className="text-red-500 text-xs mt-1">{jourOffError}</p>}
            </div>

            <div className="min-w-0 overflow-hidden">
              <label className="block text-sm font-medium text-gray-800 mb-2 truncate">
                <Clock className="inline w-4 h-4 mr-1 shrink-0" />
                {t('departureTime')}
                {validationAttempted && !bookingData.departureTime && <span className="text-red-500 ml-1">*</span>}
              </label>
              <input
                type="time"
                value={bookingData.departureTime}
                onChange={(e) => handleBookingChange('departureTime', e.target.value)}
                className="w-full min-w-0 p-2 sm:p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-xs sm:text-base text-gray-900"
                required
              />
            </div>
          </div>

          {/* Adresses */}
          <div>
            <label className="block text-sm font-medium text-gray-900 mb-2">
              <MapPin className="inline w-4 h-4 mr-1 text-green-500" />
              {t('fromLabel')}
              {validationAttempted && !tripData.fromCoords && <span className="text-red-500 ml-1">*</span>}
            </label>
            <div className="flex gap-2">
              <input
                ref={fromInputRef}
                type="text"
                placeholder={t('fromPlaceholder')}
                value={tripData.from}
                onFocus={() => { loadGoogleMapsLazy().catch(() => {}) }}
                onClick={() => {
                  if (tripData.from) {
                    setTripData(prev => ({ ...prev, from: '', fromCoords: null, distance: 0, duration: 0, durationInTraffic: undefined, price: 0 }))
                    if (fromInputRef.current) fromInputRef.current.value = ''
                  }
                }}
                onChange={(e) => setTripData(prev => ({ ...prev, from: e.target.value }))}
                className="flex-1 p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 placeholder-gray-500 text-gray-900"
                disabled={loading}
                required
              />
              <button
                type="button"
                onClick={async () => {
                  if (!navigator.geolocation) return
                  setLoading(true)
                  const onSuccess = async (pos: GeolocationPosition) => {
                    try {
                      await loadGoogleMapsLazy()
                      const geocoder = new (window as any).google.maps.Geocoder()
                      const result = await geocoder.geocode({ location: { lat: pos.coords.latitude, lng: pos.coords.longitude } })
                      if (result.results[0]) {
                        const addr = result.results[0].formatted_address
                        setTripData(prev => ({ ...prev, from: addr, fromCoords: { lat: pos.coords.latitude, lng: pos.coords.longitude } }))
                        if (fromInputRef.current) fromInputRef.current.value = addr
                      }
                    } catch { }
                    setLoading(false)
                  }
                  const onError = () => {
                    setLoading(false)
                    setError('Impossible de vous localiser. Vérifiez que la localisation est activée dans les paramètres de votre navigateur.')
                  }
                  navigator.geolocation.getCurrentPosition(onSuccess, onError, { enableHighAccuracy: false, timeout: 5000, maximumAge: 60000 })
                }}
                disabled={loading}
                className="px-3 py-3 bg-gray-200 text-gray-500 rounded-lg hover:bg-gray-300 transition-colors disabled:opacity-50 shrink-0"
                title={t('geolocate') || 'Me localiser'}
              >
                <Crosshair size={20} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-900 mb-2">
              <MapPin className="inline w-4 h-4 mr-1 text-red-500" />
              {t('toLabel')}
              {validationAttempted && !tripData.toCoords && <span className="text-red-500 ml-1">*</span>}
            </label>
            <input
              ref={toInputRef}
              type="text"
              placeholder={t('toPlaceholder')}
              value={tripData.to}
              onFocus={loadGoogleMapsLazy}
              onClick={() => {
                if (tripData.to) {
                  setTripData(prev => ({ ...prev, to: '', toCoords: null, distance: 0, duration: 0, durationInTraffic: undefined, price: 0 }))
                  if (toInputRef.current) toInputRef.current.value = ''
                }
              }}
              onChange={(e) => setTripData(prev => ({ ...prev, to: e.target.value }))}
              className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 placeholder-gray-500 text-gray-900"
              disabled={loading}
              required
            />
          </div>

          {/* Toggle aller-retour */}
          {tripData.toCoords && (
            <div className="border border-blue-200 bg-blue-50 rounded-lg p-3">
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isAllerRetour}
                  onChange={e => {
                    setIsAllerRetour(e.target.checked)
                    if (!e.target.checked) { setRetourDate(''); setRetourTime('') }
                  }}
                  className="w-4 h-4 accent-blue-600"
                />
                <span className="text-sm font-medium text-blue-800">Ajouter un retour</span>
                {isAllerRetour && retourPrice > 0 && (
                  <span className="ml-auto text-blue-700 font-semibold text-sm">+{retourPrice.toFixed(2)}€</span>
                )}
              </label>
              {isAllerRetour && (
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      <Calendar className="inline w-3 h-3 mr-1" />Date retour
                    </label>
                    <input
                      type="date"
                      value={retourDate}
                      onChange={e => setRetourDate(e.target.value)}
                      min={bookingData.departureDate || localNow().date}
                      className="w-full p-2 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 text-gray-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      <Clock className="inline w-3 h-3 mr-1" />Heure retour
                    </label>
                    <input
                      type="time"
                      value={retourTime}
                      onChange={e => setRetourTime(e.target.value)}
                      className="w-full p-2 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 text-gray-900"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Passagers et bagages - sliders */}
          <div className="grid grid-cols-2 gap-4 sm:gap-6 pb-3">
            <div className="min-w-0">
              <span className="text-sm text-gray-600 mb-2 block">{t('passengers')} : {bookingData.passengers}</span>
              <input
                type="range"
                min={1}
                max={8}
                value={bookingData.passengers}
                onChange={(e) => handleBookingChange('passengers', parseInt(e.target.value))}
                className="slider-styled w-full"
              />
            </div>

            <div className="min-w-0">
              <span className="text-sm text-gray-600 mb-2 block">{t('luggage')} : {bookingData.luggage}</span>
              <input
                type="range"
                min={0}
                max={10}
                value={bookingData.luggage}
                onChange={(e) => handleBookingChange('luggage', parseInt(e.target.value))}
                className="slider-styled w-full"
              />
            </div>
          </div>

          {/* Carte masquée — le div reste dans le DOM pour l'initialisation Google Maps */}

          {/* Informations de trajet */}
          {loading && (
            <div className="text-center py-4">
              <div className="inline-flex items-center">
                <Loader2 className="animate-spin h-6 w-6 text-blue-600 mr-2" />
                {t('calculatingRoute')}
              </div>
            </div>
          )}

          {tripData.distance > 0 && bookingData.departureDate && bookingData.departureTime && needsCapture && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <h3 className="font-semibold text-blue-800 mb-3 flex items-center">
                <Route className="w-5 h-5 mr-2" />
                {t('routeEstimate')}
              </h3>
              <div className="grid grid-cols-4 gap-2 text-sm">
                <div className="text-center">
                  <span className="text-gray-900 sm:text-gray-600 block">{t('distance')}</span>
                  <div className="font-semibold text-lg text-gray-900">{(tripData.distance || 0).toFixed(1)} km</div>
                </div>
                <div className="text-center">
                  <span className="text-gray-900 sm:text-gray-600 block">{t('duration')}</span>
                  <div className="font-semibold text-lg text-gray-900">
                    {Math.round(tripData.durationInTraffic || tripData.duration || 0)} min
                    {tripData.durationInTraffic && tripData.durationInTraffic > (tripData.duration || 0) + 2 && (
                      <span className="block text-xs text-orange-500 font-normal">avec trafic</span>
                    )}
                  </div>
                </div>
                <div className="text-center">
                  <span className="text-gray-900 sm:text-gray-600 block">{t('passengers')}</span>
                  <div className="font-semibold text-lg text-gray-900">{bookingData.passengers}</div>
                </div>
                <div className="text-center">
                  <span className="text-gray-900 sm:text-gray-600 block">{t('luggage')}</span>
                  <div className="font-semibold text-lg text-gray-900">{bookingData.luggage}</div>
                </div>
              </div>
            </div>
          )}

          {tripData.distance > 0 && tripData.price > 0 && bookingData.departureDate && bookingData.departureTime && !needsCapture && (
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <h3 className="font-semibold text-green-800 mb-3 flex items-center">
                <Route className="w-5 h-5 mr-2" />
                {t('routeEstimate')}
              </h3>
              <div className="grid grid-cols-4 gap-2 text-sm mb-4">
                <div className="text-center">
                  <span className="text-gray-900 sm:text-gray-600 block">{t('distance')}</span>
                  <div className="font-semibold text-lg text-gray-900">{(tripData.distance || 0).toFixed(1)} km</div>
                </div>
                <div className="text-center">
                  <span className="text-gray-900 sm:text-gray-600 block">{t('duration')}</span>
                  <div className="font-semibold text-lg text-gray-900">
                    {Math.round(tripData.durationInTraffic || tripData.duration || 0)} min
                    {tripData.durationInTraffic && tripData.durationInTraffic > (tripData.duration || 0) + 2 && (
                      <span className="block text-xs text-orange-500 font-normal">avec trafic</span>
                    )}
                  </div>
                </div>
                <div className="text-center">
                  <span className="text-gray-900 sm:text-gray-600 block">{t('passengers')}</span>
                  <div className="font-semibold text-lg text-gray-900">{bookingData.passengers}</div>
                </div>
                <div className="text-center">
                  <span className="text-gray-900 sm:text-gray-600 block">{t('luggage')}</span>
                  <div className="font-semibold text-lg text-gray-900">{bookingData.luggage}</div>
                </div>
              </div>
              
              <div className="pt-4 border-t border-green-200">
                <span className="block text-center text-gray-900 sm:text-gray-600 text-sm mb-2">{t('estimatedPrice')} :</span>
                {prixSansDegressif > 0 && (
                  <div className="flex items-center justify-center gap-1.5 mb-1">
                    <span className="text-sm text-gray-400 line-through">{prixSansDegressif.toFixed(0)}€</span>
                    <span className="bg-orange-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">Tarif réduit</span>
                  </div>
                )}
                {prixAvantRemise > 0 ? (
                  <>
                    {prixSansDegressif === 0 && (
                      <div className="flex items-center justify-center gap-1.5 mb-1">
                        <span className="text-sm text-gray-400 line-through">{prixAvantRemise.toFixed(0)}€</span>
                        <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">-{configPrix.remisePourcentage}%</span>
                      </div>
                    )}
                    <div className="flex items-center justify-center">
                      <span className="text-3xl font-extrabold tracking-tight text-green-700">{(tripData.price || 0).toFixed(2)}€</span>
                    </div>
                  </>
                ) : (
                <div className="flex items-center justify-center gap-2">
                  {tripData.priceDetails?.isForfait || prixSansDegressif > 0 || configPrix.affichagePrixUnique || nbVehicules > 1
                    ? <span className="text-3xl font-extrabold tracking-tight text-green-700">{(tripData.price || 0).toFixed(2)}€</span>
                    : tripData.price <= configPrix.courseMini
                      ? <>
                          <span className="text-3xl font-extrabold tracking-tight text-green-700">{(configPrix.courseMiniDe || 0).toFixed(2)}€</span>
                          <span className="text-green-700 text-lg mx-1">à</span>
                          <span className="text-3xl font-extrabold tracking-tight text-green-700">{(configPrix.courseMini || 0).toFixed(2)}€</span>
                        </>
                      : <>
                          <span className="text-3xl font-extrabold tracking-tight text-green-700">{((tripData.price || 0) - (configPrix.fraisApproche || 0)).toFixed(2)}€</span>
                          <span className="text-green-700 text-lg mx-1">à</span>
                          <span className="text-3xl font-extrabold tracking-tight text-green-700">{(tripData.price || 0).toFixed(2)}€</span>
                        </>
                  }
                </div>
                )}
                {tripData.priceDetails && tripData.priceDetails.tariffType !== 'Jour' && (
                  <div className="flex items-center justify-center mt-2">
                    <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                      tripData.priceDetails.tariffType === 'Nuit' ? 'bg-blue-200 sm:bg-blue-100 text-blue-900 sm:text-blue-800' :
                      tripData.priceDetails.tariffType === 'Férié' ? 'bg-red-200 sm:bg-red-100 text-red-900 sm:text-red-800' :
                      tripData.priceDetails.tariffType === 'Dimanche' ? 'bg-purple-200 sm:bg-purple-100 text-purple-900 sm:text-purple-800' :
                      'bg-green-200 sm:bg-green-100 text-green-900 sm:text-green-800'
                    }`}>
                      {t('tariffLabel')} {getTariffLabel(tripData.priceDetails.tariffType ?? '')}
                    </span>
                  </div>
                )}
                {tollCost > 0 && !tripData.priceDetails?.isForfait && (
                  <div className="text-center text-slate-500 text-xs mt-2">
                    Dont {tollCost.toFixed(2)}€ de péage inclus
                  </div>
                )}
                {nbVehicules > 1 && (
                  <div className="flex items-center justify-center gap-2 mt-2">
                    <span className="bg-blue-100 text-blue-800 text-xs font-semibold px-2.5 py-1 rounded-full flex items-center gap-1">
                      <Car className="w-3 h-3" />
                      2 véhicules — {((tripData.price - luggageSupplement) / 2).toFixed(2)}€ / véhicule
                    </span>
                  </div>
                )}
                {luggageSupplement > 0 && (
                  <div className="text-center text-slate-500 text-xs mt-1">
                    Dont {luggageSupplement.toFixed(2)}€ de supplément bagages
                  </div>
                )}
              </div>
            </div>
          )}

        </div>
      </div>

      {(() => {
        const isReadyToBook = tripData.fromCoords && tripData.toCoords &&
                              bookingData.departureDate && bookingData.departureTime &&
                              tripData.price && !jourOffError && !needsCapture
        return (
          <button
            onClick={() => {
              setValidationAttempted(true)

              const allFieldsValid = tripData.fromCoords && tripData.toCoords &&
                                    bookingData.departureDate && bookingData.departureTime &&
                                    bookingData.passengers && tripData.price && !jourOffError &&
                                    (!isAllerRetour || (retourDate && retourTime))

              if (allFieldsValid) {
                const pickupDt = new Date(bookingData.departureDate + 'T' + bookingData.departureTime)
                if (!isNaN(pickupDt.getTime()) && pickupDt < new Date(Date.now() - 10 * 60 * 1000)) {
                  setError('La date et heure de prise en charge sont déjà passées.')
                  return
                }
                setError('')
                setFrozenCapture(needsCapture)
                setStep(2)
                if (typeof window !== 'undefined' && (window as any).gtag) {
                  (window as any).gtag('event', 'funnel_step', { event_category: 'funnel', step: needsCapture ? 'step1_to_capture' : 'step1_to_step2', from: tripData.from?.split(',')[0], to: tripData.to?.split(',')[0], price: tripData.price })
                }
                setTimeout(scrollToModule, 150)
              }
            }}
            disabled={loading}
            className={`w-full text-white rounded-xl flex items-center justify-center transition-all disabled:bg-gray-400 disabled:cursor-not-allowed ${
              isReadyToBook
                ? 'bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 py-5 px-6 font-bold text-xl shadow-lg shadow-green-600/20 hover:shadow-xl hover:shadow-green-600/30 hover:-translate-y-0.5 active:scale-[0.98]'
                : 'bg-blue-600 hover:bg-blue-700 py-3 px-6 font-medium'
            }`}
          >
            {isReadyToBook ? <Car className="w-6 h-6 mr-2.5" /> : <Navigation className="w-5 h-5 mr-2" />}
            {!tripData.fromCoords || !tripData.toCoords ? t('selectAddresses') :
             !bookingData.departureDate || !bookingData.departureTime ? t('dateTimeRequired') :
             jourOffError ? 'Date indisponible' :
             !tripData.price ? t('calculatingPrice') :
             needsCapture ? 'Continuer' :
             'RÉSERVER MAINTENANT'}
          </button>
        )
      })()}

      {/* ── Lien devis discret sous le CTA ── */}
      {tripData.distance > 0 && tripData.price > 0 && bookingData.departureDate && bookingData.departureTime && !needsCapture && (
        <EmailCaptureForm
          estimationId={estimationId}
          tripFrom={tripData.from}
          tripTo={tripData.to}
          price={tripData.price}
          tariffType={tripData.priceDetails?.tariffType ?? 'Jour'}
          distance={tripData.distance}
          duration={tripData.duration}
          departureDate={bookingData.departureDate}
          departureTime={bookingData.departureTime}
          passengers={bookingData.passengers}
          isForfait={tripData.priceDetails?.isForfait ?? false}
          isTarifReduit={prixSansDegressif > 0}
        />
      )}
    </div>
  )

  // Soumission lead capture
  const submitLeadCapture = async () => {
    setLoading(true)
    setError('')
    try {
      const rand = Math.random().toString(36).substring(2, 6).toUpperCase()
      const reservationId = 'TBS-' + Date.now().toString().slice(-6) + '-' + rand
      const pickupTime = new Date(bookingData.departureDate + 'T' + bookingData.departureTime)

      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reservationId,
          status: 'lead_capture',
          customer: {
            name: leadFirstname,
            phone: leadPhone,
            email: leadEmail || '',
          },
          trip: {
            from: { address: tripData.from },
            to: { address: tripData.to },
            distance: tripData.distance,
          },
          pricing: {
            totalPrice: tripData.price,
            priceDetails: tripData.priceDetails,
            fourchette: (tripData.priceDetails?.isForfait || prixSansDegressif > 0 || configPrix.affichagePrixUnique || nbVehicules > 1)
              ? null
              : tripData.price <= configPrix.courseMini
                ? { de: configPrix.courseMiniDe || 0, a: configPrix.courseMini || 0 }
                : { de: (tripData.price || 0) - (configPrix.fraisApproche || 0), a: tripData.price || 0 }
          },
          bookingDetails: {
            passengers: bookingData.passengers,
            luggage: bookingData.luggage,
            nbVehicules,
            luggageSupplement,
          },
          pickupDate: pickupTime.toISOString(),
        })
      })

      if (!res.ok) {
        setError(`Impossible d'enregistrer votre demande. Veuillez réessayer ou appeler le ${TAXI_PHONE}.`)
        setLoading(false)
        return
      }

      const resData = await res.json().catch(() => ({}))
      setLeadMongoId(resData.id || '')
      setLeadReservationId(reservationId)

      setBookingData(prev => ({
        ...prev,
        customerName: leadFirstname,
        customerPhone: leadPhone,
        customerEmail: leadEmail,
      }))

      setStep(3)
      if (typeof window !== 'undefined' && (window as any).gtag) {
        (window as any).gtag('event', 'funnel_step', { event_category: 'funnel', step: 'capture_to_price', from: tripData.from?.split(',')[0], to: tripData.to?.split(',')[0], price: tripData.price })
      }
      setTimeout(scrollToModule, 150)
    } catch {
      setError('Erreur lors de l\'envoi. Veuillez réessayer.')
    } finally {
      setLoading(false)
    }
  }

  // Tracking : capture form vu (utile pour mesurer le drop-off avant soumission)
  useEffect(() => {
    if (step === 2 && frozenCapture && typeof window !== 'undefined' && (window as any).gtag) {
      (window as any).gtag('event', 'funnel_step', { event_category: 'funnel', step: 'capture_form_seen', from: tripData.from?.split(',')[0], to: tripData.to?.split(',')[0], distance: tripData.distance, price: tripData.price })
    }
  }, [step, frozenCapture, tripData.from, tripData.to, tripData.distance, tripData.price])

  // Interface étape capture lead (longue distance)
  const renderLeadCapture = () => (
    <div className="space-y-6">
      <div className="text-center mb-4">
        <div className="mx-auto w-14 h-14 bg-blue-100 rounded-full flex items-center justify-center mb-3">
          <Phone className="w-7 h-7 text-blue-600" />
        </div>
        <h3 className="text-2xl font-bold text-gray-800 mb-2">Plus qu{"'"}une étape pour votre devis</h3>
        <p className="text-gray-600 text-sm">
          {tripData.from?.split(',')[0]} → {tripData.to?.split(',')[0]} · {(tripData.distance || 0).toFixed(1)} km
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center gap-3">
          <AlertCircle className="text-red-600 shrink-0" size={20} />
          <p className="text-red-800">{error}</p>
        </div>
      )}

      <div className="max-w-md mx-auto space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-900 mb-2">
            <Users className="inline w-4 h-4 mr-1" />
            Prénom *
            {leadCaptureValidationAttempted && leadFirstname.trim().length < 2 && <span className="text-red-500 ml-1">*</span>}
          </label>
          <input
            type="text"
            placeholder="Votre prénom"
            value={leadFirstname}
            onChange={(e) => setLeadFirstname(e.target.value)}
            className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-gray-900 placeholder-gray-500"
            required
          />
          {leadCaptureValidationAttempted && leadFirstname.trim().length < 2 && (
            <p className="text-red-500 text-xs mt-1">Le prénom doit contenir au moins 2 caractères</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-900 mb-2">
            <Phone className="inline w-4 h-4 mr-1" />
            Téléphone *
            {leadCaptureValidationAttempted && !leadPhone.replace(/[\s.-]/g, '').match(/^(?:\+33|0)[1-9][0-9]{8}$/) && <span className="text-red-500 ml-1">*</span>}
          </label>
          <input
            type="tel"
            placeholder="06 12 34 56 78"
            value={leadPhone}
            onChange={(e) => setLeadPhone(e.target.value)}
            className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-gray-900 placeholder-gray-500"
            required
          />
          {leadCaptureValidationAttempted && !leadPhone.replace(/[\s.-]/g, '').match(/^(?:\+33|0)[1-9][0-9]{8}$/) && (
            <p className="text-red-500 text-xs mt-1">Numéro de téléphone français invalide</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-900 mb-2">
            <Mail className="inline w-4 h-4 mr-1" />
            Email (optionnel)
          </label>
          <input
            type="email"
            placeholder="votre@email.fr"
            value={leadEmail}
            onChange={(e) => setLeadEmail(e.target.value)}
            className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-gray-900 placeholder-gray-500"
          />
          {leadCaptureValidationAttempted && leadEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(leadEmail) && (
            <p className="text-red-500 text-xs mt-1">Format d{"'"}email invalide</p>
          )}
        </div>
      </div>

      <div className="flex gap-4 max-w-md mx-auto">
        <button
          onClick={() => {
            setStep(1)
            setTimeout(scrollToModule, 150)
          }}
          className="flex-1 bg-gray-200 text-gray-700 py-3 px-6 rounded-lg font-medium hover:bg-gray-300 transition-colors"
        >
          {t('back')}
        </button>
        <button
          onClick={() => {
            setLeadCaptureValidationAttempted(true)

            const firstnameValid = leadFirstname.trim().length >= 2
            const phoneValid = /^(?:\+33|0)[1-9][0-9]{8}$/.test(leadPhone.replace(/[\s.-]/g, ''))
            const emailValid = !leadEmail || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(leadEmail)

            if (firstnameValid && phoneValid && emailValid && !loading) {
              submitLeadCapture()
            }
          }}
          disabled={loading}
          className="flex-1 bg-green-600 text-white py-3 px-6 rounded-lg font-medium hover:bg-green-700 disabled:bg-gray-400 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
        >
          {loading ? (
            <>
              <Loader2 className="animate-spin w-5 h-5 mr-2" />
              Envoi...
            </>
          ) : (
            <>
              <Euro className="w-5 h-5 mr-2" />
              Voir mon prix
            </>
          )}
        </button>
      </div>
    </div>
  )

  // Interface étape 2 - Résumé de la réservation
  const renderStep2 = () => (
    <div className="space-y-6">
      <div className="text-center mb-8">
        <h3 className="text-2xl font-bold text-gray-800 mb-2">{t('step2Summary')}</h3>
        <p className="text-gray-900 sm:text-gray-600">{t('step2Subtitle')}</p>
      </div>

      <div className="max-w-2xl mx-auto">
        {/* Résumé complet */}
        <div className="bg-white border border-gray-200 rounded-lg p-6 shadow-sm">
          <div className="space-y-4">
            {/* Trajet */}
            <div className="flex items-center justify-between py-3 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center">
                  <MapPin className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <div className="font-medium text-gray-900">{t('journey')}</div>
                  <div className="text-sm text-gray-900 sm:text-gray-600">
                    {tripData.from?.split(',')[0]} → {tripData.to?.split(',')[0]}
                  </div>
                </div>
              </div>
              <div className="text-right">
                <div className="font-medium text-gray-900">{(tripData.distance || 0).toFixed(1)} km</div>
                <div className="text-sm text-gray-900 sm:text-gray-600">{Math.round(tripData.duration || 0)} min</div>
              </div>
            </div>

            {/* Date et heure */}
            <div className="flex items-center justify-between py-3 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-green-100 rounded-full flex items-center justify-center">
                  <Calendar className="w-5 h-5 text-green-600" />
                </div>
                <div>
                  <div className="font-medium text-gray-900">{t('pickup')}</div>
                  <div className="text-sm text-gray-900 sm:text-gray-600">
                    {t('pickupOn')} {new Date(bookingData.departureDate).toLocaleDateString(dateLocale)} {t('pickupAt')} {bookingData.departureTime}
                  </div>
                </div>
              </div>
            </div>

            {/* Passagers et bagages */}
            <div className="flex items-center justify-between py-3 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-purple-100 rounded-full flex items-center justify-center">
                  <Users className="w-5 h-5 text-purple-600" />
                </div>
                <div>
                  <div className="font-medium text-gray-900">{t('details')}</div>
                  <div className="text-sm text-gray-900 sm:text-gray-600">
                    {bookingData.passengers} {bookingData.passengers > 1 ? t('passengerPlural') : t('passengerSingular')} • {bookingData.luggage} {bookingData.luggage > 1 ? t('luggagePlural') : t('luggageSingular')}
                    {nbVehicules > 1 && <span className="ml-2 bg-blue-100 text-blue-800 text-xs font-semibold px-2 py-0.5 rounded-full">2 véhicules</span>}
                  </div>
                </div>
              </div>
            </div>

            {/* Prix */}
            <div className="bg-green-50 rounded-lg p-4 mt-6">
              <div className="text-center">
                <div className="text-sm text-green-800 sm:text-green-600 mb-1">{t('totalPriceLabel')}</div>
                {prixSansDegressif > 0 && (
                  <div className="flex items-center justify-center gap-1.5 mb-1">
                    <span className="text-sm text-gray-400 line-through">{prixSansDegressif.toFixed(0)}€</span>
                    <span className="bg-orange-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">Tarif réduit</span>
                  </div>
                )}
                {prixAvantRemise > 0 ? (
                  <>
                    {prixSansDegressif === 0 && (
                      <div className="flex items-center justify-center gap-1.5 mb-1">
                        <span className="text-sm text-gray-400 line-through">{prixAvantRemise.toFixed(0)}€</span>
                        <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">-{configPrix.remisePourcentage}%</span>
                      </div>
                    )}
                    <div className="text-3xl font-bold text-green-700">
                      {(tripData.price || 0).toFixed(2)}€
                    </div>
                  </>
                ) : (
                <>
                <div className="text-3xl font-bold text-green-700">
                  {tripData.priceDetails?.isForfait || prixSansDegressif > 0 || configPrix.affichagePrixUnique || nbVehicules > 1
                    ? `${(tripData.price || 0).toFixed(2)}€`
                    : tripData.price <= configPrix.courseMini
                      ? `${(configPrix.courseMiniDe || 0).toFixed(2)}€ à ${(configPrix.courseMini || 0).toFixed(2)}€`
                      : `${((tripData.price || 0) - (configPrix.fraisApproche || 0)).toFixed(2)}€ à ${(tripData.price || 0).toFixed(2)}€`
                  }
                </div>
                {nbVehicules > 1 && (
                  <div className="text-xs text-green-700 mt-1 font-medium">
                    2 véhicules × {((tripData.price - luggageSupplement) / 2).toFixed(2)}€
                    {luggageSupplement > 0 && ` + ${luggageSupplement.toFixed(2)}€ suppl. bagages`}
                  </div>
                )}
                {luggageSupplement > 0 && nbVehicules === 1 && (
                  <div className="text-xs text-green-700 mt-1">Dont {luggageSupplement.toFixed(2)}€ suppl. bagages</div>
                )}
                </>
                )}
                {tripData.priceDetails && tripData.priceDetails.tariffType && tripData.priceDetails.tariffType !== 'Jour' && (
                  <div className="text-xs text-blue-800 sm:text-blue-600 mt-2 font-medium">
                    ✓ {t('tariffLabel')} {getTariffLabel(tripData.priceDetails.tariffType ?? '')} {t('tariffApplied')}
                  </div>
                )}
              </div>
              {isAllerRetour && retourPrice > 0 && (
                <div className="mt-4 border-t border-green-200 pt-3 text-sm">
                  <div className="flex justify-between text-gray-700 mb-1">
                    <span>Aller</span>
                    <span className="font-medium">{(tripData.price || 0).toFixed(2)}€</span>
                  </div>
                  <div className="flex justify-between text-gray-700 mb-2">
                    <span>Retour · {retourDate ? new Date(retourDate + 'T00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) : ''} {retourTime}</span>
                    <span className="font-medium">{retourPrice.toFixed(2)}€</span>
                  </div>
                  <div className="flex justify-between font-bold text-green-800 border-t border-green-200 pt-2">
                    <span>Total aller-retour</span>
                    <span>{((tripData.price || 0) + retourPrice).toFixed(2)}€</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex gap-4 max-w-2xl mx-auto">
        <button
          onClick={() => {
            setStep(frozenCapture ? 2 : 1)
            if (typeof window !== 'undefined' && (window as any).gtag) {
              (window as any).gtag('event', 'funnel_abandon', { event_category: 'funnel', step: 'summary_back' })
            }
            setTimeout(scrollToModule, 150)
          }}
          className="flex-1 bg-gray-200 text-gray-700 py-3 px-6 rounded-lg font-medium hover:bg-gray-300 transition-colors"
        >
          {t('back')}
        </button>
        <button
          onClick={() => {
            setStep(frozenCapture ? 4 : 3)
            if (typeof window !== 'undefined' && (window as any).gtag) {
              (window as any).gtag('event', 'funnel_step', { event_category: 'funnel', step: 'summary_to_details' })
            }
            setTimeout(scrollToModule, 150)
          }}
          className="flex-1 bg-blue-600 text-white py-3 px-6 rounded-lg font-medium hover:bg-blue-700 transition-colors"
        >
          {t('continue')}
        </button>
      </div>
    </div>
  )

  // Interface étape 3 - Coordonnées client
  const renderStep3 = () => {
    // Vérifie si les réservations en ligne sont fermées à cette heure
    const resaClosed = (() => {
      if (configPrix.reservationFermeeActive) return true
      const now = new Date()
      const cur = now.getHours() * 60 + now.getMinutes()
      const open = parseHM(configPrix.heureOuvertureResa, 7 * 60)
      const close = parseHM(configPrix.heureFermetureResa, 23 * 60)
      return close > open ? (cur < open || cur >= close) : (cur >= close && cur < open)
    })()

    if (resaClosed) return (
      <div className="text-center space-y-6 py-4">
        <div className="mx-auto w-20 h-20 bg-indigo-100 rounded-full flex items-center justify-center">
          <span className="text-4xl">🌙</span>
        </div>
        <div>
          <h3 className="text-2xl font-bold text-gray-800 mb-2">Réservation en ligne fermée</h3>
          <p className="text-gray-500 text-sm">
            {configPrix.reservationFermeeActive
              ? 'Les réservations en ligne sont temporairement indisponibles.'
              : `La réservation en ligne est disponible de ${configPrix.heureOuvertureResa} à ${configPrix.heureFermetureResa}.`}
          </p>
        </div>
        <a
          href={`tel:${TAXI_PHONE}`}
          className="inline-flex items-center gap-3 bg-green-600 hover:bg-green-700 text-white font-bold px-8 py-4 rounded-2xl text-lg transition-colors shadow-lg"
        >
          <Phone className="w-6 h-6" />
          Appelez-nous
        </a>
        <p className="text-gray-400 text-xs">{TAXI_PHONE}</p>
        <button
          onClick={() => { setStep(frozenCapture ? 3 : 2); setTimeout(scrollToModule, 150) }}
          className="text-sm text-gray-500 hover:text-gray-700 underline"
        >
          Retour
        </button>
      </div>
    )

    return (
    <div className="space-y-6">
      <div className="text-center mb-8">
        <h3 className="text-2xl font-bold text-gray-800 mb-2">{t('step3Title')}</h3>
      </div>

      {/* Messages d'erreur */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center gap-3">
          <AlertCircle className="text-red-600 shrink-0" size={20} />
          <p className="text-red-800">{error}</p>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-6">
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-900 mb-2">
              <Users className="inline w-4 h-4 mr-1" />
              {t('fullName')}
              {step3ValidationAttempted && !bookingData.customerName && <span className="text-red-500 ml-1">*</span>}
            </label>
            <input
              type="text"
              placeholder={t('fullName')}
              value={bookingData.customerName}
              onChange={(e) => handleBookingChange('customerName', e.target.value)}
              className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-gray-900 placeholder-gray-500"
              required
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-900 mb-2">
              <Phone className="inline w-4 h-4 mr-1" />
              {t('phone')}
              {step3ValidationAttempted && !/^(?:\+33|0)[1-9][0-9]{8}$/.test(bookingData.customerPhone.replace(/[\s.-]/g, '')) && <span className="text-red-500 ml-1">*</span>}
            </label>
            <input
              type="tel"
              placeholder="06 12 34 56 78"
              value={bookingData.customerPhone}
              onChange={(e) => handleBookingChange('customerPhone', e.target.value)}
              className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-gray-900 placeholder-gray-500"
              required
            />
            {step3ValidationAttempted && !/^(?:\+33|0)[1-9][0-9]{8}$/.test(bookingData.customerPhone.replace(/[\s.-]/g, '')) && (
              <p className="text-red-500 text-xs mt-1">Numéro de téléphone français invalide (06 ou +33)</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-900 mb-2">
              <Mail className="inline w-4 h-4 mr-1" />
              {t('email')}
            </label>
            <input
              type="email"
              placeholder={language === 'en' ? 'your@email.com' : language === 'es' ? 'su@email.com' : 'votre@email.fr'}
              value={bookingData.customerEmail}
              onChange={(e) => handleBookingChange('customerEmail', e.target.value)}
              className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-gray-900 placeholder-gray-500"
            />
            {step3ValidationAttempted && bookingData.customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bookingData.customerEmail) && (
              <p className="text-red-500 text-xs mt-1">Format d'email invalide</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-900 mb-2">
              {t('notes')}
            </label>
            <textarea
              placeholder={t('notesPlaceholder')}
              value={bookingData.notes}
              onChange={(e) => handleBookingChange('notes', e.target.value)}
              rows={3}
              className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 resize-none text-gray-900 placeholder-gray-500"
            />
          </div>
        </div>

        {/* Résumé de commande */}
        <div className="bg-gray-50 rounded-lg p-6">
          <h3 className="font-semibold text-gray-800 mb-4">{t('bookingDetails')}</h3>
          <div className="space-y-3 text-sm text-gray-900">
            <div className="flex justify-between">
              <span>{t('tripLabel')}</span>
              <span className="font-medium text-right">
                {tripData.from?.split(',')[0]} → {tripData.to?.split(',')[0]}
              </span>
            </div>
            <div className="flex justify-between">
              <span>{t('distanceLabel')}</span>
              <span className="font-medium">{(tripData.distance || 0).toFixed(1)} km</span>
            </div>
            <div className="flex justify-between">
              <span>{t('durationLabel')}</span>
              <span className="font-medium">{Math.round(tripData.duration || 0)} min</span>
            </div>
            <div className="flex justify-between">
              <span>{t('dateLabel')}</span>
              <span className="font-medium">{new Date(bookingData.departureDate).toLocaleDateString(dateLocale)}</span>
            </div>
            <div className="flex justify-between">
              <span>{t('timeLabel')}</span>
              <span className="font-medium">{bookingData.departureTime}</span>
            </div>
            <div className="flex justify-between">
              <span>{t('passengersLabel')}</span>
              <span className="font-medium">{bookingData.passengers}</span>
            </div>
            <div className="flex justify-between">
              <span>{t('luggageLabel')}</span>
              <span className="font-medium">{bookingData.luggage}</span>
            </div>
            {nbVehicules > 1 && (
              <div className="flex justify-between text-blue-700">
                <span>Véhicules</span>
                <span className="font-medium">2 × {((tripData.price - luggageSupplement) / 2).toFixed(2)}€</span>
              </div>
            )}
            {luggageSupplement > 0 && (
              <div className="flex justify-between text-orange-700">
                <span>Suppl. bagages</span>
                <span className="font-medium">+{luggageSupplement.toFixed(2)}€</span>
              </div>
            )}
            {isAllerRetour && retourDate && retourTime && (
              <div className="flex justify-between text-blue-700 font-medium">
                <span>Retour</span>
                <span>{retourDate ? new Date(retourDate + 'T00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) : ''} {retourTime} · {retourPrice > 0 ? `${retourPrice.toFixed(2)}€` : '...'}</span>
              </div>
            )}
            <hr className="my-3" />
            <div className="flex justify-between text-lg font-bold">
              <span>{t('totalPrice')}:</span>
              <div className="text-right">
                {prixSansDegressif > 0 && (
                  <div className="flex items-center justify-end gap-1 mb-0.5">
                    <span className="text-xs text-gray-400 line-through font-normal">{prixSansDegressif.toFixed(0)}€</span>
                    <span className="bg-orange-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">Tarif réduit</span>
                  </div>
                )}
                {prixAvantRemise > 0 ? (
                  <>
                    {prixSansDegressif === 0 && (
                      <div className="flex items-center justify-end gap-1 mb-0.5">
                        <span className="text-xs text-gray-400 line-through font-normal">{prixAvantRemise.toFixed(0)}€</span>
                        <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">-{configPrix.remisePourcentage}%</span>
                      </div>
                    )}
                    <span className="text-green-800 sm:text-green-600 font-semibold">
                      {(tripData.price || 0).toFixed(2)}€
                    </span>
                  </>
                ) : (
                <span className="text-green-800 sm:text-green-600 font-semibold">
                  {tripData.priceDetails?.isForfait || prixSansDegressif > 0 || configPrix.affichagePrixUnique || nbVehicules > 1
                    ? `${(tripData.price || 0).toFixed(2)}€`
                    : tripData.price <= configPrix.courseMini
                      ? `${(configPrix.courseMiniDe || 0).toFixed(2)}€ à ${(configPrix.courseMini || 0).toFixed(2)}€`
                      : `${((tripData.price || 0) - (configPrix.fraisApproche || 0)).toFixed(2)}€ à ${(tripData.price || 0).toFixed(2)}€`
                  }
                </span>
                )}
              </div>
            </div>
            {isAllerRetour && retourPrice > 0 && (
              <div className="flex justify-between text-base font-bold text-blue-800 border-t border-blue-200 pt-2 mt-1">
                <span>Total aller-retour</span>
                <span>{((tripData.price || 0) + retourPrice).toFixed(2)}€</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex gap-4">
        <button
          onClick={() => {
            setStep(frozenCapture ? 3 : 2)
            if (typeof window !== 'undefined' && (window as any).gtag) {
              (window as any).gtag('event', 'funnel_abandon', { event_category: 'funnel', step: 'details_back_to_summary' })
            }
            setTimeout(scrollToModule, 150)
          }}
          className="flex-1 bg-gray-200 text-gray-700 py-3 px-6 rounded-lg font-medium hover:bg-gray-300 transition-colors"
        >
          {t('back')}
        </button>
        <button
          onClick={() => {
            setStep3ValidationAttempted(true)

            const nameValid = bookingData.customerName.trim().length >= 2
            const phoneValid = /^(?:\+33|0)[1-9][0-9]{8}$/.test(bookingData.customerPhone.replace(/[\s.-]/g, ''))
            const emailValid = !bookingData.customerEmail || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bookingData.customerEmail)

            if (nameValid && phoneValid && emailValid && !loading) {
              submitReservation()
            }
          }}
          disabled={loading}
          className="flex-1 bg-green-600 text-white py-3 px-6 rounded-lg font-medium hover:bg-green-700 disabled:bg-gray-400 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
        >
          {loading ? (
            <>
              <Loader2 className="animate-spin w-5 h-5 mr-2" />
              {t('loading')}...
            </>
          ) : (
            <>
              <CheckCircle className="w-5 h-5 mr-2" />
              {t('confirmBooking')}
            </>
          )}
        </button>
      </div>
    </div>
    )
  }

  // Interface étape 4 - Confirmation
  const renderStep4 = () => (
    <div className="text-center space-y-6">
      <div className="mx-auto w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mb-4">
        <CheckCircle className="w-8 h-8 text-green-600" />
      </div>
      <h3 className="text-2xl font-bold text-gray-800">{t('bookingConfirmed')}</h3>
      
      {reservation && (
        <div className="bg-white border border-green-200 rounded-lg p-6 max-w-md mx-auto">
          <h4 className="font-semibold text-gray-900 mb-4">{retourReservationId ? 'Aller — ' : ''}{t('bookingDetails')}</h4>
          <div className="space-y-2 text-sm text-gray-900 text-left">
            <div><strong>{t('reservationNumber')} :</strong> {reservation.reservationId}</div>
            <div><strong>{t('clientLabel')}</strong> {reservation.customer.name}</div>
            <div><strong>{t('phoneLabel')}</strong> {reservation.customer.phone}</div>
            <div><strong>{t('tripLabel')}</strong> {(typeof reservation.trip.from === 'string' ? reservation.trip.from : reservation.trip.from?.address || '').split(',')[0]} → {(typeof reservation.trip.to === 'string' ? reservation.trip.to : reservation.trip.to?.address || '').split(',')[0]}</div>
            <div><strong>{t('priceLabel')}</strong> {reservation.pricing.totalPrice.toFixed(2)}€</div>
            <div><strong>{t('distanceLabel')}</strong> {reservation.trip.distance.toFixed(1)} km</div>
            <div><strong>{t('pickupLabel')}</strong> {reservation.estimatedPickupTime}</div>
          </div>
        </div>
      )}

      {retourReservationId && (
        <div className="bg-white border border-blue-200 rounded-lg p-6 max-w-md mx-auto">
          <h4 className="font-semibold text-blue-900 mb-4">Retour — réservé</h4>
          <div className="space-y-2 text-sm text-gray-900 text-left">
            <div><strong>N° réservation :</strong> {retourReservationId}</div>
            <div><strong>Trajet :</strong> {tripData.to?.split(',')[0]} → {tripData.from?.split(',')[0]}</div>
            <div><strong>Date :</strong> {retourDate ? new Date(retourDate + 'T' + retourTime).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}</div>
            <div><strong>Prix :</strong> {retourPrice.toFixed(2)}€</div>
          </div>
        </div>
      )}

      {/* Prochaines étapes */}
      {reservation && reservation.next_steps && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-6 max-w-md mx-auto">
          <h4 className="font-semibold text-blue-800 mb-3">{t('nextSteps')}</h4>
          <ul className="text-sm text-blue-900 sm:text-blue-700 space-y-2 text-left">
            {reservation.next_steps.map((step, index) => (
              <li key={index} className="flex items-start gap-2">
                <CheckCircle className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                {step}
              </li>
            ))}
          </ul>
        </div>
      )}

      {success && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-4">
          <p className="text-green-800">{success}</p>
        </div>
      )}

      <button
        onClick={() => {
          setStep(1)
          setTripData({
            from: '',
            to: '',
            fromCoords: null,
            toCoords: null,
            distance: 0,
            duration: 0,
            price: 0,
            priceDetails: {},
            routeInfo: null,
            serviceAreaValidation: { valid: true }
          })
          setTollCost(0)
          setMarcheLenteCost(0)
          const { date: nd, time: nt } = localNow()
          setBookingData({
            passengers: 1,
            luggage: 0,
            departureDate: nd,
            departureTime: nt,
            customerName: '',
            customerPhone: '',
            customerEmail: '',
            notes: '',
            language: language
          })
          setReservation(null)
          setEstimationId(null)
          setSuccess('')
          setError('')
          setValidationAttempted(false)
          setStep3ValidationAttempted(false)
          setLeadFirstname('')
          setLeadPhone('')
          setLeadEmail('')
          setLeadCaptureValidationAttempted(false)
          setLeadMongoId('')
          setLeadReservationId('')
          setFrozenCapture(false)
          setIsAllerRetour(false)
          setRetourDate('')
          setRetourTime('')
          setRetourPrice(0)
          setRetourReservationId('')
        }}
        className="bg-blue-600 text-white py-3 px-8 rounded-lg font-medium hover:bg-blue-700 transition-colors"
      >
        {t('newBooking')}
      </button>
    </div>
  )

  return (
    <div className="bg-gradient-to-br from-blue-50 to-green-50 rounded-2xl shadow-2xl border-2 border-blue-300 p-3 sm:p-4 lg:p-4 w-full relative mx-auto max-w-7xl my-4" style={{boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25), 0 0 0 1px rgba(59, 130, 246, 0.1)'}}>
      {/* Ancre invisible pour le scroll avec offset */}
      <div id="reservation" className="absolute -top-20"></div>

      <div ref={moduleRef}>
      {/* Header compact */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center">
          <div className="bg-blue-600 p-2 rounded-full mr-3">
            <Car className="w-5 h-5 text-white" />
          </div>
          <h2 id="reservation-title" className="text-lg lg:text-xl font-bold text-gray-800">{t('bookNow')} <span className="text-green-600">{t('bookNowHighlight')}</span></h2>
        </div>
        <LanguageSelector language={language} onChange={handleLanguageChange} />
      </div>

      {/* Indicateur d'étapes — masqué à l'étape 1 */}
      {step > 1 && (
      <div className="flex justify-center mb-4">
        <div className="flex items-center space-x-3">
          {Array.from({ length: totalSteps }, (_, i) => i + 1).map((stepNum) => (
            <div key={stepNum} className="flex items-center">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-medium transition-colors ${
                step >= stepNum ? 'bg-blue-600 text-white' : 'bg-gray-300 sm:bg-gray-200 text-gray-900 sm:text-gray-600'
              }`}>
                {stepNum}
              </div>
              {stepNum < totalSteps && <div className={`w-6 h-0.5 transition-colors ${step > stepNum ? 'bg-blue-600' : 'bg-gray-200'}`} />}
            </div>
          ))}
        </div>
      </div>
      )}

      {/* Contenu principal */}
      <div className="bg-white rounded-xl shadow-lg border border-gray-100 p-3 sm:p-4 lg:p-5 w-full">
        {step === 1 && renderStep1()}
        {step === 2 && (frozenCapture ? renderLeadCapture() : renderStep2())}
        {step === 3 && (frozenCapture ? renderStep2() : renderStep3())}
        {step === 4 && (frozenCapture ? renderStep3() : renderStep4())}
        {step === 5 && renderStep4()}
      </div>

      {/* Note d'information */}
      {step < totalSteps && (
        <div className="mt-2 text-center text-xs text-gray-800 sm:text-gray-500">
          <p className="text-blue-600 font-medium">{t('requiredFields')}</p>
        </div>
      )}
      </div>
    </div>
  )
}

export default TaxiBookingHomePreview