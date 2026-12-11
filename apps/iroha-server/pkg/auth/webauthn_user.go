package auth

import (
	"context"
	"crypto/rand"
	"encoding/json"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/go-webauthn/webauthn/webauthn"
	"github.com/google/uuid"
)

type webauthnUser struct {
	id          uuid.UUID
	user        models.User
	credentials []webauthn.Credential
}

func (u *webauthnUser) WebAuthnID() []byte          { return u.user.WebauthnHandle }
func (u *webauthnUser) WebAuthnName() string        { return u.user.Username }
func (u *webauthnUser) WebAuthnDisplayName() string { return displayName(u.user) }
func (u *webauthnUser) WebAuthnCredentials() []webauthn.Credential {
	return u.credentials
}

func (s *Service) webauthnUser(ctx context.Context, who Principal, ensureHandle bool) (*webauthnUser, error) {
	userID, _, err := principalIDs(who)
	if err != nil {
		return nil, err
	}
	var user models.User
	if err := s.db.WithContext(ctx).Where("id = ?", userID).Take(&user).Error; err != nil {
		return nil, err
	}
	if len(user.WebauthnHandle) == 0 && ensureHandle {
		handle := make([]byte, 64)
		if _, err := rand.Read(handle); err != nil {
			return nil, err
		}
		if err := s.db.WithContext(ctx).Model(&user).Update("webauthn_handle", handle).Error; err != nil {
			return nil, err
		}
		user.WebauthnHandle = handle
	}
	return s.loadWebauthnUser(ctx, user)
}

func (s *Service) loadWebauthnUser(ctx context.Context, user models.User) (*webauthnUser, error) {
	var rows []models.Passkey
	if err := s.db.WithContext(ctx).Where("user_id = ?", user.ID).Find(&rows).Error; err != nil {
		return nil, err
	}
	creds := make([]webauthn.Credential, 0, len(rows))
	for _, row := range rows {
		var c webauthn.Credential
		if err := json.Unmarshal(row.Credential, &c); err != nil {
			return nil, err
		}
		creds = append(creds, c)
	}
	return &webauthnUser{id: user.ID, user: user, credentials: creds}, nil
}

func principalIDs(who Principal) (uuid.UUID, uuid.UUID, error) {
	userID, err := ids.Decode(ids.UserPrefix, who.UserID)
	if err != nil {
		return uuid.Nil, uuid.Nil, ErrUnauthenticated
	}
	sessionID, err := ids.Decode(ids.SessionPrefix, who.SessionID)
	if err != nil {
		return uuid.Nil, uuid.Nil, ErrUnauthenticated
	}
	return userID, sessionID, nil
}

func passkeyInfo(row models.Passkey) PasskeyInfo {
	return PasskeyInfo{
		ID:         ids.Encode(ids.PasskeyPrefix, row.ID),
		Name:       row.Name,
		CreatedAt:  row.CreatedAt,
		LastUsedAt: row.LastUsedAt,
	}
}
